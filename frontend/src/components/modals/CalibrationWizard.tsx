import React, { useState } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { CheckCircle2, X } from 'lucide-react';
import { TenantHardwareDevice, CalibrationCommand, CalibrationTestIntake } from '../../types';
import { recordTestIntake, requestCalibration, RecordTestIntakeInput } from '../../hooks/useCalibration';
import { useApp } from '../../context/AppContext';
import { formatNumber } from '../../utils/format';
import { inputClass, monoInputClass } from '../ui/form';

type WizardStep = 'REFERENCE' | 'DRAIN' | 'MEASURED' | 'DEVIATION' | 'CONFIRM' | 'DONE';

interface Props {
  device: TenantHardwareDevice;
  /** Doğrulama alımıysa (FE-814 Kapsam: "Doğrulama alımı adımı") hangi komutu doğruladığı. */
  verifiesCommand?: CalibrationCommand | null;
  onClose: () => void;
  onRequested: (command: CalibrationCommand) => void;
}

/**
 * FE-814 Kapsam: "Test alım sihirbazı: referans hacim girişi → test alımı →
 * ölçülen değer → sapma → önerilen K-factor → onay." Teknik Not: "Sihirbaz
 * sahada tek başına çalışan teknisyen tarafından kullanılacak; her adımda
 * ne yapması gerektiği açıkça yazılmalıdır." + "Önerilen K-factor kabul
 * edilmeden uygulanmamalı; kullanıcı değeri elle de düzenleyebilmelidir."
 *
 * FUEL-404.2 (backend) sapma/öneri hesabını ZATEN yapıyor (deviationRatio,
 * proposedKFactor, recommendedKFactor — son 2 test alımının ortalaması) —
 * bu sihirbaz yalnızca o API'yi adım adım bir akışa oturtuyor, formülü
 * TEKRARLAMIYOR.
 */
export const CalibrationWizard: React.FC<Props> = ({ device, verifiesCommand, onClose, onRequested }) => {
  const { t } = useTranslation();
  const { tanks, showToast } = useApp();
  const [step, setStep] = useState<WizardStep>('REFERENCE');
  const [referenceVolumeLiters, setReferenceVolumeLiters] = useState('');
  const [tankName, setTankName] = useState(device.tankName || tanks.find(t => t.siteName === device.siteName)?.name || '');
  const [ambientTemp, setAmbientTemp] = useState('');
  const [measuredLiters, setMeasuredLiters] = useState('');
  const [isSubmittingIntake, setIsSubmittingIntake] = useState(false);
  const [intakeResult, setIntakeResult] = useState<{ intake: CalibrationTestIntake; recommendedKFactor: number; basedOnSingleMeasurement: boolean } | null>(null);
  const [finalKFactor, setFinalKFactor] = useState('');
  const [reason, setReason] = useState('');
  const [isSubmittingCalibration, setIsSubmittingCalibration] = useState(false);

  const siteTanks = tanks.filter(t => t.siteName === device.siteName);

  const handleSubmitIntake = async () => {
    const refVol = Number(referenceVolumeLiters);
    const measured = Number(measuredLiters);
    if (!tankName || !refVol || refVol <= 0 || !measured || measured <= 0) return;
    setIsSubmittingIntake(true);
    try {
      const input: RecordTestIntakeInput = {
        tankName,
        siteName: device.siteName,
        referenceVolumeLiters: refVol,
        measuredLiters: measured,
        ambientTemperatureCelsius: ambientTemp ? Number(ambientTemp) : undefined,
        verifiesCalibrationCommandId: verifiesCommand?.id
      };
      const result = await recordTestIntake(device.deviceId, input);
      setIntakeResult(result);
      setFinalKFactor(result.recommendedKFactor.toFixed(4));
      setStep('DEVIATION');
    } catch (err: any) {
      showToast(t('components.calibrationWizard.toast.intakeError', { message: err.message }), 'error');
    } finally {
      setIsSubmittingIntake(false);
    }
  };

  const handleSubmitCalibration = async () => {
    const value = Number(finalKFactor);
    if (!value || value <= 0 || !reason.trim()) return;
    setIsSubmittingCalibration(true);
    try {
      const command = await requestCalibration(device.deviceId, {
        newKFactor: value,
        reason: reason.trim(),
        referenceMeasurement: intakeResult ? {
          referenceVolumeLiters: intakeResult.intake.referenceVolumeLiters,
          measuredLiters: intakeResult.intake.measuredLiters,
          ambientTemperatureCelsius: intakeResult.intake.ambientTemperatureCelsius ?? undefined
        } : undefined
      });
      onRequested(command);
      setStep('DONE');
    } catch (err: any) {
      showToast(t('components.calibrationWizard.toast.calibrationError', { message: err.message }), 'error');
    } finally {
      setIsSubmittingCalibration(false);
    }
  };

  const stepIndex = { REFERENCE: 1, DRAIN: 2, MEASURED: 3, DEVIATION: 4, CONFIRM: 5, DONE: 6 }[step];

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div data-testid="calibration-wizard" className="bg-surface-container-low border border-outline-variant/20 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
        <div className="px-6 py-5 border-b border-outline-variant/10 bg-surface-container flex items-center justify-between shrink-0">
          <div>
            <span className="text-[10px] font-mono font-bold text-primary uppercase tracking-widest block">
              {t('components.calibrationWizard.stepHeader', {
                mode: verifiesCommand
                  ? t('components.calibrationWizard.modeVerification')
                  : t('components.calibrationWizard.modeTestIntake'),
                step: stepIndex,
                total: 6
              })}
            </span>
            <h3 className="text-lg font-black text-primary tracking-tight uppercase">{device.name} ({device.deviceId})</h3>
          </div>
          <button
            type="button"
            data-testid="calibration-wizard-close"
            onClick={onClose}
            aria-label={t('components.calibrationWizard.close')}
            className="p-2 hover:bg-surface-bright rounded-full transition-colors text-on-surface-variant cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto custom-scrollbar">
          {step === 'REFERENCE' && (
            <div className="space-y-4">
              <p className="text-xs text-on-surface-variant">
                <Trans
                  i18nKey="components.calibrationWizard.step1Instruction"
                  components={{ strong: <strong className="text-primary" /> }}
                />
              </p>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">{t('components.calibrationWizard.tankLabel')}</label>
                <select
                  data-testid="wizard-tank-select"
                  value={tankName}
                  onChange={(e) => setTankName(e.target.value)}
                  className={inputClass}
                >
                  <option value="">{t('components.calibrationWizard.selectPlaceholder')}</option>
                  {siteTanks.map(t => <option key={t.id} value={t.name}>{t.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">{t('components.calibrationWizard.referenceVolumeLabel')}</label>
                <input
                  type="number"
                  data-testid="wizard-reference-volume"
                  value={referenceVolumeLiters}
                  onChange={(e) => setReferenceVolumeLiters(e.target.value)}
                  placeholder={t('components.calibrationWizard.referenceVolumePlaceholder')}
                  className={monoInputClass}
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">{t('components.calibrationWizard.ambientTempLabel')}</label>
                <input
                  type="number"
                  value={ambientTemp}
                  onChange={(e) => setAmbientTemp(e.target.value)}
                  className={monoInputClass}
                />
              </div>
              <button
                data-testid="wizard-next"
                onClick={() => setStep('DRAIN')}
                disabled={!tankName || !referenceVolumeLiters || Number(referenceVolumeLiters) <= 0}
                className="w-full py-3 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer disabled:opacity-40"
              >
                {t('components.calibrationWizard.next')}
              </button>
            </div>
          )}

          {step === 'DRAIN' && (
            <div className="space-y-4">
              <p className="text-xs text-on-surface-variant">
                <Trans
                  i18nKey="components.calibrationWizard.step2Instruction"
                  values={{ deviceName: device.name, volume: referenceVolumeLiters }}
                  components={{
                    strong: <strong className="text-primary" />,
                    vol: <strong className="text-on-surface" />
                  }}
                />
              </p>
              <div className="flex items-center gap-3">
                <button onClick={() => setStep('REFERENCE')} className="flex-1 py-3 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer">{t('components.calibrationWizard.back')}</button>
                <button data-testid="wizard-next" onClick={() => setStep('MEASURED')} className="flex-1 py-3 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer">
                  {t('components.calibrationWizard.drainCompletedNext')}
                </button>
              </div>
            </div>
          )}

          {step === 'MEASURED' && (
            <div className="space-y-4">
              <p className="text-xs text-on-surface-variant">
                <Trans
                  i18nKey="components.calibrationWizard.step3Instruction"
                  components={{ strong: <strong className="text-primary" /> }}
                />
              </p>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">{t('components.calibrationWizard.measuredVolumeLabel')}</label>
                <input
                  type="number"
                  data-testid="wizard-measured-value"
                  value={measuredLiters}
                  onChange={(e) => setMeasuredLiters(e.target.value)}
                  placeholder={t('components.calibrationWizard.measuredVolumePlaceholder')}
                  autoFocus
                  className={monoInputClass}
                />
              </div>
              <div className="flex items-center gap-3">
                <button onClick={() => setStep('DRAIN')} className="flex-1 py-3 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer">{t('components.calibrationWizard.back')}</button>
                <button
                  data-testid="wizard-next"
                  onClick={handleSubmitIntake}
                  disabled={!measuredLiters || Number(measuredLiters) <= 0 || isSubmittingIntake}
                  className="flex-1 py-3 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer disabled:opacity-40"
                >
                  {isSubmittingIntake ? t('components.calibrationWizard.calculating') : t('components.calibrationWizard.calculateDeviation')}
                </button>
              </div>
            </div>
          )}

          {step === 'DEVIATION' && intakeResult && (
            <div className="space-y-4" data-testid="wizard-deviation-result">
              <p className="text-xs text-on-surface-variant">
                <Trans
                  i18nKey="components.calibrationWizard.step4Instruction"
                  components={{ strong: <strong className="text-primary" /> }}
                />
              </p>
              <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-lg p-4 space-y-2 text-xs font-mono">
                <div className="flex justify-between"><span className="text-on-surface-variant">{t('components.calibrationWizard.reference')}</span><span className="text-on-surface">{t('components.calibrationWizard.litersValue', { value: intakeResult.intake.referenceVolumeLiters })}</span></div>
                <div className="flex justify-between"><span className="text-on-surface-variant">{t('components.calibrationWizard.measured')}</span><span className="text-on-surface">{t('components.calibrationWizard.litersValue', { value: intakeResult.intake.measuredLiters })}</span></div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">{t('components.calibrationWizard.deviation')}</span>
                  <span data-testid="wizard-deviation-pct" className={intakeResult.intake.deviationRatio > 0.05 ? 'text-red-600 font-bold' : 'text-emerald-700 font-bold'}>
                    {t('components.calibrationWizard.percentValue', { value: formatNumber(intakeResult.intake.deviationRatio * 100, { digits: 2 }) })}
                  </span>
                </div>
                <div className="flex justify-between"><span className="text-on-surface-variant">{t('components.calibrationWizard.currentKFactor')}</span><span className="text-on-surface">{formatNumber(intakeResult.intake.kFactorAtTest, { digits: 4 })}</span></div>
                <div className="flex justify-between border-t border-outline-variant/10 pt-2"><span className="text-primary font-bold">{t('components.calibrationWizard.recommendedKFactor')}</span><span data-testid="wizard-recommended-k" className="text-primary font-bold">{formatNumber(intakeResult.recommendedKFactor, { digits: 4 })}</span></div>
              </div>
              {intakeResult.basedOnSingleMeasurement && (
                <p data-testid="wizard-single-measurement-warning" className="text-[10px] text-amber-700 bg-amber-500/10 border border-amber-500/20 rounded-lg p-2.5">
                  {t('components.calibrationWizard.singleMeasurementWarning')}
                </p>
              )}
              <div className="flex items-center gap-3">
                <button onClick={() => setStep('MEASURED')} className="flex-1 py-3 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer">{t('components.calibrationWizard.back')}</button>
                <button data-testid="wizard-next" onClick={() => setStep('CONFIRM')} className="flex-1 py-3 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer">
                  {t('components.calibrationWizard.next')}
                </button>
              </div>
            </div>
          )}

          {step === 'CONFIRM' && (
            <div className="space-y-4">
              <p className="text-xs text-on-surface-variant">
                <Trans
                  i18nKey="components.calibrationWizard.step5Instruction"
                  components={{ strong: <strong className="text-primary" /> }}
                />
              </p>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">{t('components.calibrationWizard.newKFactorLabel')}</label>
                <input
                  type="number"
                  step="0.0001"
                  data-testid="wizard-final-k-factor"
                  value={finalKFactor}
                  onChange={(e) => setFinalKFactor(e.target.value)}
                  className={monoInputClass}
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">{t('components.calibrationWizard.reasonLabel')}</label>
                <input
                  type="text"
                  data-testid="wizard-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={t('components.calibrationWizard.reasonPlaceholder')}
                  className={inputClass}
                />
              </div>
              <div className="flex items-center gap-3">
                <button onClick={() => setStep('DEVIATION')} className="flex-1 py-3 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer">{t('components.calibrationWizard.back')}</button>
                <button
                  data-testid="wizard-submit"
                  onClick={handleSubmitCalibration}
                  disabled={!finalKFactor || Number(finalKFactor) <= 0 || !reason.trim() || isSubmittingCalibration}
                  className="flex-1 py-3 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer disabled:opacity-40"
                >
                  {isSubmittingCalibration ? t('components.calibrationWizard.sending') : t('components.calibrationWizard.acceptAndSend')}
                </button>
              </div>
            </div>
          )}

          {step === 'DONE' && (
            <div className="space-y-4 text-center py-4" data-testid="wizard-done">
              <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
              <p className="text-xs text-on-surface-variant">
                {t('components.calibrationWizard.doneMessage')}
              </p>
              <button onClick={onClose} className="w-full py-3 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer">{t('components.calibrationWizard.close')}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
