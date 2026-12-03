import React, { useState } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { X, CheckCircle2 } from 'lucide-react';
import { TenantHardwareDevice, CalibrationCommand, CalibrationTestIntake } from '../types';
import { recordTestIntake, requestCalibration, RecordTestIntakeInput } from '../hooks/useCalibration';
import { useApp } from '../context/AppContext';
import { formatNumber } from '../utils/format';
import { inputClass, monoInputClass } from './ui/form';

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
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div data-testid="calibration-wizard" className="bg-[#1c1b1b] border border-[#514532]/30 rounded-xl p-6 max-w-lg w-full space-y-5 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#514532]/20 pb-4">
          <div>
            <span className="text-[10px] font-mono font-bold text-[#ffdca1] uppercase tracking-widest block">
              {t('components.calibrationWizard.stepHeader', {
                mode: verifiesCommand
                  ? t('components.calibrationWizard.modeVerification')
                  : t('components.calibrationWizard.modeTestIntake'),
                step: stepIndex,
                total: 6
              })}
            </span>
            <h3 className="text-base font-bold text-[#e5e2e1] uppercase">{device.name} ({device.deviceId})</h3>
          </div>
          <button data-testid="calibration-wizard-close" onClick={onClose} aria-label={t('components.calibrationWizard.close')} className="text-[#d5c4ab] hover:text-[#e5e2e1] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {step === 'REFERENCE' && (
          <div className="space-y-4">
            <p className="text-xs text-[#d5c4ab]">
              <Trans
                i18nKey="components.calibrationWizard.step1Instruction"
                components={{ strong: <strong className="text-[#ffdca1]" /> }}
              />
            </p>
            <div>
              <label className="text-[10px] font-mono text-[#d5c4ab] block mb-1">{t('components.calibrationWizard.tankLabel')}</label>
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
              <label className="text-[10px] font-mono text-[#d5c4ab] block mb-1">{t('components.calibrationWizard.referenceVolumeLabel')}</label>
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
              <label className="text-[10px] font-mono text-[#d5c4ab] block mb-1">{t('components.calibrationWizard.ambientTempLabel')}</label>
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
              className="w-full py-3 bg-[#ffdca1] text-[#412d00] rounded-md text-xs font-black cursor-pointer disabled:opacity-40"
            >
              {t('components.calibrationWizard.next')}
            </button>
          </div>
        )}

        {step === 'DRAIN' && (
          <div className="space-y-4">
            <p className="text-xs text-[#d5c4ab]">
              <Trans
                i18nKey="components.calibrationWizard.step2Instruction"
                values={{ deviceName: device.name, volume: referenceVolumeLiters }}
                components={{
                  strong: <strong className="text-[#ffdca1]" />,
                  vol: <strong className="text-[#e5e2e1]" />
                }}
              />
            </p>
            <div className="flex items-center gap-3">
              <button onClick={() => setStep('REFERENCE')} className="flex-1 py-3 bg-[#20201f] text-[#d5c4ab] rounded-md text-xs font-bold cursor-pointer">{t('components.calibrationWizard.back')}</button>
              <button data-testid="wizard-next" onClick={() => setStep('MEASURED')} className="flex-1 py-3 bg-[#ffdca1] text-[#412d00] rounded-md text-xs font-black cursor-pointer">
                {t('components.calibrationWizard.drainCompletedNext')}
              </button>
            </div>
          </div>
        )}

        {step === 'MEASURED' && (
          <div className="space-y-4">
            <p className="text-xs text-[#d5c4ab]">
              <Trans
                i18nKey="components.calibrationWizard.step3Instruction"
                components={{ strong: <strong className="text-[#ffdca1]" /> }}
              />
            </p>
            <div>
              <label className="text-[10px] font-mono text-[#d5c4ab] block mb-1">{t('components.calibrationWizard.measuredVolumeLabel')}</label>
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
              <button onClick={() => setStep('DRAIN')} className="flex-1 py-3 bg-[#20201f] text-[#d5c4ab] rounded-md text-xs font-bold cursor-pointer">{t('components.calibrationWizard.back')}</button>
              <button
                data-testid="wizard-next"
                onClick={handleSubmitIntake}
                disabled={!measuredLiters || Number(measuredLiters) <= 0 || isSubmittingIntake}
                className="flex-1 py-3 bg-[#ffdca1] text-[#412d00] rounded-md text-xs font-black cursor-pointer disabled:opacity-40"
              >
                {isSubmittingIntake ? t('components.calibrationWizard.calculating') : t('components.calibrationWizard.calculateDeviation')}
              </button>
            </div>
          </div>
        )}

        {step === 'DEVIATION' && intakeResult && (
          <div className="space-y-4" data-testid="wizard-deviation-result">
            <p className="text-xs text-[#d5c4ab]">
              <Trans
                i18nKey="components.calibrationWizard.step4Instruction"
                components={{ strong: <strong className="text-[#ffdca1]" /> }}
              />
            </p>
            <div className="bg-[#0e0e0e] border border-[#514532]/30 rounded-md p-4 space-y-2 text-xs font-mono">
              <div className="flex justify-between"><span className="text-[#d5c4ab]">{t('components.calibrationWizard.reference')}</span><span className="text-[#e5e2e1]">{t('components.calibrationWizard.litersValue', { value: intakeResult.intake.referenceVolumeLiters })}</span></div>
              <div className="flex justify-between"><span className="text-[#d5c4ab]">{t('components.calibrationWizard.measured')}</span><span className="text-[#e5e2e1]">{t('components.calibrationWizard.litersValue', { value: intakeResult.intake.measuredLiters })}</span></div>
              <div className="flex justify-between">
                <span className="text-[#d5c4ab]">{t('components.calibrationWizard.deviation')}</span>
                <span data-testid="wizard-deviation-pct" className={intakeResult.intake.deviationRatio > 0.05 ? 'text-[#ffb4ab] font-bold' : 'text-[#a1e8a2] font-bold'}>
                  {t('components.calibrationWizard.percentValue', { value: formatNumber(intakeResult.intake.deviationRatio * 100, { digits: 2 }) })}
                </span>
              </div>
              <div className="flex justify-between"><span className="text-[#d5c4ab]">{t('components.calibrationWizard.currentKFactor')}</span><span className="text-[#e5e2e1]">{formatNumber(intakeResult.intake.kFactorAtTest, { digits: 4 })}</span></div>
              <div className="flex justify-between border-t border-[#514532]/20 pt-2"><span className="text-[#ffdca1] font-bold">{t('components.calibrationWizard.recommendedKFactor')}</span><span data-testid="wizard-recommended-k" className="text-[#ffdca1] font-bold">{formatNumber(intakeResult.recommendedKFactor, { digits: 4 })}</span></div>
            </div>
            {intakeResult.basedOnSingleMeasurement && (
              <p data-testid="wizard-single-measurement-warning" className="text-[10px] text-[#ffb77f] bg-[#2a1f10] border border-[#ffb800]/30 rounded-md p-2">
                {t('components.calibrationWizard.singleMeasurementWarning')}
              </p>
            )}
            <div className="flex items-center gap-3">
              <button onClick={() => setStep('MEASURED')} className="flex-1 py-3 bg-[#20201f] text-[#d5c4ab] rounded-md text-xs font-bold cursor-pointer">{t('components.calibrationWizard.back')}</button>
              <button data-testid="wizard-next" onClick={() => setStep('CONFIRM')} className="flex-1 py-3 bg-[#ffdca1] text-[#412d00] rounded-md text-xs font-black cursor-pointer">
                {t('components.calibrationWizard.next')}
              </button>
            </div>
          </div>
        )}

        {step === 'CONFIRM' && (
          <div className="space-y-4">
            <p className="text-xs text-[#d5c4ab]">
              <Trans
                i18nKey="components.calibrationWizard.step5Instruction"
                components={{ strong: <strong className="text-[#ffdca1]" /> }}
              />
            </p>
            <div>
              <label className="text-[10px] font-mono text-[#d5c4ab] block mb-1">{t('components.calibrationWizard.newKFactorLabel')}</label>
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
              <label className="text-[10px] font-mono text-[#d5c4ab] block mb-1">{t('components.calibrationWizard.reasonLabel')}</label>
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
              <button onClick={() => setStep('DEVIATION')} className="flex-1 py-3 bg-[#20201f] text-[#d5c4ab] rounded-md text-xs font-bold cursor-pointer">{t('components.calibrationWizard.back')}</button>
              <button
                data-testid="wizard-submit"
                onClick={handleSubmitCalibration}
                disabled={!finalKFactor || Number(finalKFactor) <= 0 || !reason.trim() || isSubmittingCalibration}
                className="flex-1 py-3 bg-gradient-to-r from-[#ffb800] to-[#ff8a00] text-[#412d00] rounded-md text-xs font-black cursor-pointer disabled:opacity-40"
              >
                {isSubmittingCalibration ? t('components.calibrationWizard.sending') : t('components.calibrationWizard.acceptAndSend')}
              </button>
            </div>
          </div>
        )}

        {step === 'DONE' && (
          <div className="space-y-4 text-center py-4" data-testid="wizard-done">
            <CheckCircle2 className="w-10 h-10 text-[#a1e8a2] mx-auto" />
            <p className="text-xs text-[#d5c4ab]">
              {t('components.calibrationWizard.doneMessage')}
            </p>
            <button onClick={onClose} className="w-full py-3 bg-[#20201f] text-[#d5c4ab] rounded-md text-xs font-bold cursor-pointer">{t('components.calibrationWizard.close')}</button>
          </div>
        )}
      </div>
    </div>
  );
};
