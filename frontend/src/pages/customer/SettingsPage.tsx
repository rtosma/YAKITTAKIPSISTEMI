import React, { useState, useEffect } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Zap, Wrench, Play, Power, Square, Cpu, CheckCircle2, Lock, Sliders, AlertTriangle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatNumber } from '../../utils/format';

export const SettingsPage: React.FC = () => {
  const { t } = useTranslation();
  const { 
    kFactor, 
    calibrationMultiplier, 
    setCalibrationMultiplier, 
    saveEEPROMCalibration, 
    showToast,
    isManagerMode
  } = useApp();

  // Wizard state: 'IDLE' | 'FLOWING' | 'INPUT_VOLUME' | 'SAVED'
  const [calibState, setCalibState] = useState<'IDLE' | 'FLOWING' | 'INPUT_VOLUME' | 'SAVED'>('IDLE');
  const [showConfirmModal, setShowConfirmModal] = useState<boolean>(false);
  
  // Calibration variables as required
  const [pulsSayaci, setPulsSayaci] = useState<number>(0);
  const [actualVolumeLiters, setActualVolumeLiters] = useState<number>(10.0);
  const [isFlowSimulating, setIsFlowSimulating] = useState<boolean>(false);
  
  // General Manual Settings
  const [manualMultiplier, setManualMultiplier] = useState<number>(calibrationMultiplier);
  const [smsAlerts, setSmsAlerts] = useState<boolean>(true);
  const [emailAlerts, setEmailAlerts] = useState<boolean>(true);

  // Live simulation of Hardware Interrupt pulses during FLOWING step
  useEffect(() => {
    let interval: any;
    if (calibState === 'FLOWING' && isFlowSimulating) {
      interval = setInterval(() => {
        setPulsSayaci(prev => prev + 25); // Simulating 25 pulses per tick
      }, 200);
    }
    return () => clearInterval(interval);
  }, [calibState, isFlowSimulating]);

  // Step 1: Start Calibration - Reset puls_sayaci
  const handleStartCalibration = () => {
    setPulsSayaci(0);
    setIsFlowSimulating(true);
    setCalibState('FLOWING');
    showToast(t('customer.settings.toast.calibrationStarted'), 'info');
  };

  // Step 2: Stop Flow & Finish Measurement
  const handleStopFlow = () => {
    setIsFlowSimulating(false);
    setCalibState('INPUT_VOLUME');
    showToast(t('customer.settings.toast.flowStopped', { pulses: pulsSayaci }), 'info');
  };

  // Step 3 & 4 & 5: Calculation and EEPROM Flash Storage
  const calculatedNewKFactor = actualVolumeLiters > 0 && pulsSayaci > 0 
    ? Number((pulsSayaci / actualVolumeLiters).toFixed(2))
    : kFactor;

  const calculatedNewMultiplier = actualVolumeLiters > 0 && pulsSayaci > 0 
    ? Number((actualVolumeLiters / pulsSayaci).toFixed(5))
    : calibrationMultiplier;

  const handleSaveToEEPROM = () => {
    if (actualVolumeLiters <= 0 || pulsSayaci <= 0) {
      showToast(t('customer.settings.toast.invalidCalibrationInput'), 'error');
      return;
    }

    saveEEPROMCalibration(calculatedNewKFactor, calculatedNewMultiplier);
    setManualMultiplier(calculatedNewMultiplier);
    setCalibState('SAVED');
  };

  const handleManualSave = (e: React.FormEvent) => {
    e.preventDefault();
    setCalibrationMultiplier(manualMultiplier);
    showToast(t('customer.settings.toast.manualSaved', { multiplier: manualMultiplier }), 'success');
  };

  return (
    <div className="space-y-4 max-w-4xl">

      {/* Kompakt Üst Çubuk */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-base font-semibold text-on-surface tracking-tight">
          {t('customer.settings.title')}
        </h1>

        <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg text-xs font-mono shrink-0">
          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
          <span className="text-on-surface-variant">{t('customer.settings.kFactorShort')}</span>
          <span className="font-semibold text-emerald-700 tabular-nums">
            {t('customer.settings.eepromBadgeValue', {
              kFactor: formatNumber(kFactor, { digits: 2 }),
              multiplier: calibrationMultiplier
            })}
          </span>
        </div>
      </div>

      {/* Main Calibration Wizard Box (ONLY VISIBLE IN MANAGER MODE) */}
      {isManagerMode ? (
        <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-6 space-y-6 relative overflow-hidden">
          <div className="absolute top-0 right-0 bg-primary/8 text-primary text-[11px] font-medium px-3 py-1.5 rounded-bl-xl border-l border-b border-slate-200 flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5" />
            <span>{t('customer.settings.wizard.interruptBadge')}</span>
          </div>

          <div className="border-b border-slate-100 pb-4 pt-2 sm:pt-0">
            <h2 className="text-sm font-semibold text-on-surface flex items-center gap-2">
              <Wrench className="w-4 h-4 text-primary shrink-0" />
              <span>{t('customer.settings.wizard.title')}</span>
            </h2>
            <p className="text-xs text-on-surface-variant mt-1.5">
              <Trans
                i18nKey="customer.settings.wizard.description"
                components={{ strong: <strong /> }}
              />
            </p>
          </div>

          {/* Wizard Steps Stepper Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center select-none">
            {[
              { step: 'IDLE', num: '1', title: t('customer.settings.wizard.steps.idle') },
              { step: 'FLOWING', num: '2', title: t('customer.settings.wizard.steps.flowing') },
              { step: 'INPUT_VOLUME', num: '3', title: t('customer.settings.wizard.steps.inputVolume') },
              { step: 'SAVED', num: '4', title: t('customer.settings.wizard.steps.saved') }
            ].map((item) => (
              <div
                key={item.step}
                className={`p-2.5 rounded-lg border text-xs font-mono transition-all ${
                  calibState === item.step
                    ? 'bg-primary-container/15 border-primary-container text-primary font-bold shadow'
                    : 'bg-surface-container-lowest border-outline-variant/20 text-on-surface-variant/60'
                }`}
              >
                <span className="block text-[10px] font-black tracking-widest opacity-80">{t('customer.settings.wizard.stepNumber', { num: item.num })}</span>
                <span className="truncate block">{item.title}</span>
              </div>
            ))}
          </div>

          {/* STEP 1: IDLE / START */}
          {calibState === 'IDLE' && (
            <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-xl p-6 space-y-4 text-center">
              <div className="w-12 h-12 bg-primary-container/10 border border-primary-container/30 text-primary-container rounded-xl flex items-center justify-center mx-auto">
                <Play className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-sm font-black text-on-surface uppercase font-mono">{t('customer.settings.wizard.step1.title')}</h3>
                <p className="text-xs text-on-surface-variant/80">
                  <Trans
                    i18nKey="customer.settings.wizard.step1.description"
                    components={{ code: <code className="text-emerald-700 font-mono font-bold" /> }}
                  />
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowConfirmModal(true)}
                className="px-5 py-2.5 bg-primary text-on-primary-container hover:bg-primary-container font-medium rounded-lg text-xs transition-colors cursor-pointer shadow-xs inline-flex items-center gap-2"
              >
                <Power className="w-3.5 h-3.5" />
                <span>{t('customer.settings.wizard.step1.startButton')}</span>
              </button>
            </div>
          )}

          {/* STEP 2: FLOWING / ACCUMULATING PULSES */}
          {calibState === 'FLOWING' && (
            <div className="bg-slate-50/70 border border-emerald-200 rounded-xl p-6 space-y-5 text-center">
              <div className="flex flex-wrap justify-between items-center gap-2 bg-white px-4 py-2.5 rounded-lg border border-slate-200">
                <span className="text-xs font-medium text-emerald-700 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
                  <span>{t('customer.settings.wizard.step2.flowActiveBanner')}</span>
                </span>
                <span className="text-xs font-mono text-on-surface-variant">{t('customer.settings.wizard.step2.missedPulses')}</span>
              </div>

              <div className="space-y-2 py-4">
                <span className="text-xs font-medium text-on-surface-variant block">{t('customer.settings.wizard.step2.accumulatedLabel')}</span>
                <div className="text-4xl font-semibold font-mono text-emerald-700 tracking-tight bg-white border border-emerald-200 py-4 px-6 rounded-xl inline-block min-w-[240px] tabular-nums">
                  {pulsSayaci} <span className="text-sm font-normal text-on-surface-variant">{t('customer.settings.wizard.step2.pulseUnitLower')}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setPulsSayaci(prev => prev + 100)}
                  className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface font-medium text-xs rounded-lg transition-colors cursor-pointer"
                >
                  {t('customer.settings.wizard.step2.addPulsesTestButton')}
                </button>
                <button
                  type="button"
                  onClick={() => setIsFlowSimulating(!isFlowSimulating)}
                  className={`px-3.5 py-2 font-medium text-xs rounded-lg border transition-colors cursor-pointer ${
                    isFlowSimulating
                      ? 'bg-red-50 border-red-200 text-red-600 hover:bg-red-100/70'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100/70'
                  }`}
                >
                  {isFlowSimulating ? t('customer.settings.wizard.step2.pauseFlowButton') : t('customer.settings.wizard.step2.resumeFlowButton')}
                </button>
              </div>

              <p className="text-xs text-on-surface-variant max-w-md mx-auto">
                {t('customer.settings.wizard.step2.hint')}
              </p>

              <button
                type="button"
                onClick={handleStopFlow}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white font-medium rounded-lg text-xs transition-colors cursor-pointer shadow-xs inline-flex items-center gap-2"
              >
                <Square className="w-3.5 h-3.5" />
                <span>{t('customer.settings.wizard.step2.stopButton')}</span>
              </button>
            </div>
          )}

          {/* STEP 3: INPUT ACTUAL VOLUME & CALCULATE */}
          {calibState === 'INPUT_VOLUME' && (
            <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-5 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                {/* Left Column: Input Question */}
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-on-surface border-b border-slate-200/80 pb-2">
                    {t('customer.settings.wizard.step3.inputTitle')}
                  </h3>

                  <div className="bg-white border border-slate-200 p-3 rounded-lg flex justify-between items-center font-mono">
                    <span className="text-xs font-sans text-on-surface-variant">{t('customer.settings.wizard.step3.measuredPulsesLabel')}</span>
                    <span className="text-sm text-emerald-700 font-semibold tabular-nums">{t('customer.settings.wizard.step3.pulsesValue', { pulses: pulsSayaci })}</span>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-on-surface block">
                      {t('customer.settings.wizard.step3.actualVolumeLabel')}
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={actualVolumeLiters}
                        onChange={(e) => setActualVolumeLiters(Number(e.target.value))}
                        className="w-full bg-white border border-slate-200 text-on-surface font-mono text-base font-semibold rounded-lg px-3 py-2.5 pr-16 outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors tabular-nums"
                      />
                      <span className="absolute right-3 top-3 text-xs font-mono text-on-surface-variant">{t('customer.settings.wizard.step3.literUnit')}</span>
                    </div>
                    <p className="text-xs text-on-surface-variant">
                      {t('customer.settings.wizard.step3.actualVolumeHint')}
                    </p>
                  </div>
                </div>

                {/* Right Column: Calculated Results */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-on-surface border-b border-slate-100 pb-2">
                    {t('customer.settings.wizard.step3.calculatedTitle')}
                  </h3>

                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-on-surface-variant">{t('customer.settings.wizard.step3.formulaLabel')}</span>
                      <span className="font-mono text-on-surface">{t('customer.settings.wizard.step3.formulaValue')}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-on-surface-variant">{t('customer.settings.wizard.step3.currentKFactorLabel')}</span>
                      <span className="font-mono text-on-surface-variant tabular-nums">{t('customer.settings.wizard.pulsePerLiter', { value: formatNumber(kFactor, { digits: 2 }) })}</span>
                    </div>
                    <div className="pt-2 border-t border-slate-100 flex justify-between items-center">
                      <span className="text-on-surface font-medium">{t('customer.settings.wizard.step3.newKFactorLabel')}</span>
                      <span className="text-sm font-mono text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded-md tabular-nums">
                        {t('customer.settings.wizard.pulsePerLiter', { value: calculatedNewKFactor })}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-on-surface-variant">{t('customer.settings.wizard.step3.calculatedMultiplierLabel')}</span>
                      <span className="font-mono text-primary font-medium tabular-nums">{t('customer.settings.wizard.multiplierValue', { value: calculatedNewMultiplier })}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveToEEPROM}
                    className="w-full py-2.5 bg-primary text-on-primary-container hover:bg-primary-container font-medium rounded-lg text-xs transition-colors cursor-pointer shadow-xs mt-2 flex items-center justify-center gap-2"
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    <span>{t('customer.settings.wizard.step3.saveEepromButton')}</span>
                  </button>
                </div>

              </div>
            </div>
          )}

          {/* STEP 4: EEPROM SAVED CONFIRMATION */}
          {calibState === 'SAVED' && (
            <div className="bg-slate-50/70 border border-emerald-200 rounded-xl p-6 space-y-4 text-center">
              <div className="w-11 h-11 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-5 h-5" />
              </div>

              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-emerald-700">
                  {t('customer.settings.wizard.step4.title')}
                </h3>
                <p className="text-xs text-on-surface-variant max-w-lg mx-auto">
                  <Trans
                    i18nKey="customer.settings.wizard.step4.description"
                    values={{ kFactor }}
                    components={{ strong: <strong /> }}
                  />
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 max-w-md mx-auto grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-[11px] font-medium text-on-surface-variant block">{t('customer.settings.wizard.step4.newKFactorLabel')}</span>
                  <span className="text-sm font-mono font-semibold text-emerald-700 tabular-nums">{t('customer.settings.wizard.pulsePerLiter', { value: kFactor })}</span>
                </div>
                <div>
                  <span className="text-[11px] font-medium text-on-surface-variant block">{t('customer.settings.wizard.step4.multiplierLabel')}</span>
                  <span className="text-sm font-mono font-semibold text-primary tabular-nums">{t('customer.settings.wizard.multiplierValue', { value: calibrationMultiplier })}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setCalibState('IDLE')}
                className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface text-xs font-medium rounded-lg transition-colors cursor-pointer"
              >
                {t('customer.settings.wizard.step4.restartButton')}
              </button>
            </div>
          )}

        </div>
      ) : (
        <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5 flex items-center gap-3.5">
          <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-on-surface">
              {t('customer.settings.fieldModeLocked.title')}
            </h3>
            <p className="text-xs text-on-surface-variant mt-0.5">
              <Trans
                i18nKey="customer.settings.fieldModeLocked.description"
                components={{ strong: <strong /> }}
              />
            </p>
          </div>
        </div>
      )}

      {/* Manual Fine-Tuning & Notification Channels */}
      <form onSubmit={handleManualSave} className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5 space-y-5">

        {/* Manuel Çarpan Ayarı (Sadece Yönetici Modunda Görünür) */}
        {isManagerMode && (
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-on-surface border-b border-slate-100 pb-2.5 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-primary" />
              <span>{t('customer.settings.manualSection.title')}</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-on-surface-variant block">
                  {t('customer.settings.manualSection.multiplierLabel')}
                </label>
                <input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  max="10.0000"
                  value={manualMultiplier}
                  onChange={(e) => setManualMultiplier(Number(e.target.value))}
                  className="w-full bg-white border border-slate-200 text-on-surface font-mono text-sm font-semibold rounded-lg px-3 py-2.5 outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors tabular-nums"
                />
              </div>
              <div className="text-xs text-on-surface-variant space-y-1 bg-slate-50/70 p-3.5 rounded-lg border border-slate-200/80">
                <span className="text-on-surface font-semibold block">{t('customer.settings.manualSection.tipHeading')}</span>
                <p className="leading-relaxed">{t('customer.settings.manualSection.tipText')}</p>
              </div>
            </div>
          </div>
        )}

        {/* Otomatik Alarm Kanalları */}
        <div className="space-y-3 pt-4 border-t border-slate-100">
          <h3 className="text-sm font-semibold text-on-surface border-b border-slate-100 pb-2.5">
            {t('customer.settings.alertsSection.title')}
          </h3>

          <div className="space-y-2.5">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={smsAlerts}
                onChange={(e) => setSmsAlerts(e.target.checked)}
                className="w-4 h-4 accent-primary rounded"
              />
              <span className="text-xs text-on-surface">
                {t('customer.settings.alertsSection.smsLabel')}
              </span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={emailAlerts}
                onChange={(e) => setEmailAlerts(e.target.checked)}
                className="w-4 h-4 accent-primary rounded"
              />
              <span className="text-xs text-on-surface">
                {t('customer.settings.alertsSection.emailLabel')}
              </span>
            </label>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 flex justify-end">
          <button
            type="submit"
            className="px-4 py-2 bg-primary text-on-primary-container hover:bg-primary-container font-medium rounded-lg text-xs transition-colors cursor-pointer shadow-xs"
          >
            {t('customer.settings.manualSection.saveButton')}
          </button>
        </div>

      </form>

      {/* Confirmation Warning Modal */}
      {showConfirmModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">

            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-semibold text-sm text-on-surface">
                  {t('customer.settings.confirmModal.title')}
                </h3>
                <span className="text-xs text-on-surface-variant">{t('customer.settings.confirmModal.subtitle')}</span>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3.5 space-y-2.5 text-xs text-on-surface-variant">
              <p className="leading-relaxed">
                <Trans
                  i18nKey="customer.settings.confirmModal.description"
                  components={{
                    strong: <strong className="text-emerald-700" />,
                    highlight: <span className="text-primary font-medium" />
                  }}
                />
              </p>
              <div className="p-2.5 bg-amber-50/70 border border-amber-200/70 rounded-lg text-xs text-amber-800 font-medium">
                {t('customer.settings.confirmModal.warning')}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface text-xs rounded-lg transition-colors cursor-pointer font-medium"
              >
                {t('customer.settings.confirmModal.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowConfirmModal(false);
                  handleStartCalibration();
                }}
                className="px-4 py-2 bg-primary text-on-primary-container hover:bg-primary-container font-medium rounded-lg text-xs transition-colors cursor-pointer shadow-xs flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{t('customer.settings.confirmModal.confirm')}</span>
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};


