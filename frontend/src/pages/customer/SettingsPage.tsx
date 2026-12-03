import React, { useState, useEffect } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Zap, Wrench, Play, Power, Square, Cpu, CheckCircle2, Lock, Sliders, AlertTriangle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatNumber } from '../../utils/format';

export const SettingsPage: React.FC = () => {
  const { t } = useTranslation();
  const { 
    currentCompany, 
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
    <div className="space-y-8 max-w-4xl">

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-black font-mono text-primary uppercase tracking-[0.2em] block mb-1">
            {t('customer.settings.eyebrow')}
          </span>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase">
            {t('customer.settings.title')}
          </h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">
              {t('customer.settings.subtitle', { company: currentCompany.name })}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 bg-surface-container-low border-l-4 border-green-500 px-4 py-2.5 rounded-r-lg shrink-0">
          <span className="w-2.5 h-2.5 rounded-full bg-green-400 animate-pulse shrink-0"></span>
          <div className="text-left font-mono">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-on-surface-variant block">{t('customer.settings.eepromBadgeLabel')}</span>
            <span className="text-xs font-bold text-emerald-700">
              {t('customer.settings.eepromBadgeValue', {
                kFactor: formatNumber(kFactor, { digits: 2 }),
                multiplier: calibrationMultiplier
              })}
            </span>
          </div>
        </div>
      </div>

      {/* Main Calibration Wizard Box (ONLY VISIBLE IN MANAGER MODE) */}
      {isManagerMode ? (
        <div className="bg-surface-container-low border border-primary-container/30 rounded-xl p-6 space-y-6 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 bg-primary-container/10 text-primary-container text-[10px] font-mono font-black px-3 py-1.5 rounded-bl-xl border-l border-b border-primary-container/30 flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5" />
            <span>{t('customer.settings.wizard.interruptBadge')}</span>
          </div>

          <div className="border-b border-outline-variant/10 pb-4 pt-2 sm:pt-0">
            <h2 className="text-sm font-black text-primary uppercase font-mono flex items-center gap-2 tracking-wide">
              <Wrench className="w-4 h-4 text-primary-container shrink-0" />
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
                className="px-8 py-3 bg-primary-container text-on-primary-container hover:bg-primary font-black rounded-lg text-xs uppercase tracking-widest transition-all active:scale-95 cursor-pointer shadow-lg shadow-primary-container/10 inline-flex items-center gap-2"
              >
                <Power className="w-4 h-4" />
                <span>{t('customer.settings.wizard.step1.startButton')}</span>
              </button>
            </div>
          )}

          {/* STEP 2: FLOWING / ACCUMULATING PULSES */}
          {calibState === 'FLOWING' && (
            <div className="bg-surface-container-lowest border border-green-500/30 rounded-xl p-6 space-y-5 text-center">
              <div className="flex flex-wrap justify-between items-center gap-2 bg-surface-container-low px-4 py-2.5 rounded-lg border border-outline-variant/20">
                <span className="text-xs font-mono text-emerald-700 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-green-400 animate-ping"></span>
                  <span>{t('customer.settings.wizard.step2.flowActiveBanner')}</span>
                </span>
                <span className="text-[11px] font-mono text-on-surface-variant">{t('customer.settings.wizard.step2.missedPulses')}</span>
              </div>

              <div className="space-y-2 py-4">
                <span className="text-xs font-mono text-on-surface-variant uppercase block">{t('customer.settings.wizard.step2.accumulatedLabel')}</span>
                <div className="text-5xl font-black font-mono text-emerald-700 tracking-wider bg-surface border border-green-500/30 py-4 px-6 rounded-xl inline-block min-w-[240px] shadow-inner">
                  {pulsSayaci} <span className="text-base text-on-surface-variant">{t('customer.settings.wizard.step2.pulseUnitLower')}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setPulsSayaci(prev => prev + 100)}
                  className="px-4 py-2 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface font-mono text-xs rounded-lg transition-colors cursor-pointer"
                >
                  {t('customer.settings.wizard.step2.addPulsesTestButton')}
                </button>
                <button
                  type="button"
                  onClick={() => setIsFlowSimulating(!isFlowSimulating)}
                  className={`px-4 py-2 font-mono text-xs rounded-lg border transition-colors cursor-pointer ${
                    isFlowSimulating
                      ? 'bg-red-500/10 border-red-500/30 text-red-600 hover:bg-red-500/20'
                      : 'bg-green-500/10 border-green-500/30 text-emerald-700 hover:bg-green-500/20'
                  }`}
                >
                  {isFlowSimulating ? t('customer.settings.wizard.step2.pauseFlowButton') : t('customer.settings.wizard.step2.resumeFlowButton')}
                </button>
              </div>

              <p className="text-xs text-on-surface-variant/80 max-w-md mx-auto">
                {t('customer.settings.wizard.step2.hint')}
              </p>

              <button
                type="button"
                onClick={handleStopFlow}
                className="px-8 py-3 bg-red-600 hover:bg-red-700 text-white font-black rounded-lg text-xs uppercase tracking-widest transition-all active:scale-95 cursor-pointer shadow-lg inline-flex items-center gap-2"
              >
                <Square className="w-4 h-4" />
                <span>{t('customer.settings.wizard.step2.stopButton')}</span>
              </button>
            </div>
          )}

          {/* STEP 3: INPUT ACTUAL VOLUME & CALCULATE */}
          {calibState === 'INPUT_VOLUME' && (
            <div className="bg-surface-container-lowest border border-primary/30 rounded-xl p-6 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                {/* Left Column: Input Question */}
                <div className="space-y-4">
                  <h3 className="text-xs font-mono font-black text-primary uppercase tracking-wider border-b border-outline-variant/10 pb-2">
                    {t('customer.settings.wizard.step3.inputTitle')}
                  </h3>

                  <div className="bg-surface-container-low border border-outline-variant/20 p-3 rounded-lg flex justify-between items-center font-mono">
                    <span className="text-xs text-on-surface-variant">{t('customer.settings.wizard.step3.measuredPulsesLabel')}</span>
                    <span className="text-base text-emerald-700 font-bold">{t('customer.settings.wizard.step3.pulsesValue', { pulses: pulsSayaci })}</span>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-mono font-bold text-on-surface block">
                      {t('customer.settings.wizard.step3.actualVolumeLabel')}
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={actualVolumeLiters}
                        onChange={(e) => setActualVolumeLiters(Number(e.target.value))}
                        className="w-full bg-surface border border-primary/40 text-primary font-mono text-lg font-bold rounded-lg p-3 pr-16 outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
                      />
                      <span className="absolute right-3 top-4 text-xs font-mono text-on-surface-variant">{t('customer.settings.wizard.step3.literUnit')}</span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant/70 font-mono">
                      {t('customer.settings.wizard.step3.actualVolumeHint')}
                    </p>
                  </div>
                </div>

                {/* Right Column: Calculated Results */}
                <div className="bg-surface-container-low border border-outline-variant/20 rounded-xl p-4 space-y-3">
                  <h3 className="text-xs font-mono font-black text-emerald-700 uppercase tracking-wider border-b border-outline-variant/10 pb-2">
                    {t('customer.settings.wizard.step3.calculatedTitle')}
                  </h3>

                  <div className="space-y-2 font-mono text-xs">
                    <div className="flex justify-between">
                      <span className="text-on-surface-variant">{t('customer.settings.wizard.step3.formulaLabel')}</span>
                      <span className="text-on-surface">{t('customer.settings.wizard.step3.formulaValue')}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-on-surface-variant">{t('customer.settings.wizard.step3.currentKFactorLabel')}</span>
                      <span className="text-on-surface-variant">{t('customer.settings.wizard.pulsePerLiter', { value: formatNumber(kFactor, { digits: 2 }) })}</span>
                    </div>
                    <div className="pt-2 border-t border-outline-variant/20 flex justify-between items-center">
                      <span className="text-primary font-bold">{t('customer.settings.wizard.step3.newKFactorLabel')}</span>
                      <span className="text-base text-emerald-700 font-black bg-green-500/10 px-2 py-0.5 rounded border border-green-500/20">
                        {t('customer.settings.wizard.pulsePerLiter', { value: calculatedNewKFactor })}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="text-on-surface-variant">{t('customer.settings.wizard.step3.calculatedMultiplierLabel')}</span>
                      <span className="text-primary">{t('customer.settings.wizard.multiplierValue', { value: calculatedNewMultiplier })}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveToEEPROM}
                    className="w-full py-3 bg-primary-container text-on-primary-container hover:bg-primary font-black rounded-lg text-xs uppercase tracking-widest transition-all active:scale-95 cursor-pointer shadow-lg shadow-primary-container/10 mt-2 flex items-center justify-center gap-2"
                  >
                    <Cpu className="w-4 h-4" />
                    <span>{t('customer.settings.wizard.step3.saveEepromButton')}</span>
                  </button>
                </div>

              </div>
            </div>
          )}

          {/* STEP 4: EEPROM SAVED CONFIRMATION */}
          {calibState === 'SAVED' && (
            <div className="bg-surface-container-lowest border border-green-500/30 rounded-xl p-6 space-y-4 text-center">
              <div className="w-12 h-12 bg-green-500/10 border border-green-500/30 text-emerald-700 rounded-xl flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>

              <div className="space-y-1">
                <h3 className="text-base font-black text-emerald-700 uppercase font-mono">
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

              <div className="bg-surface-container-low border border-outline-variant/20 rounded-xl p-4 max-w-md mx-auto grid grid-cols-2 gap-4 font-mono text-xs">
                <div>
                  <span className="text-[10px] font-black tracking-wider text-on-surface-variant block uppercase">{t('customer.settings.wizard.step4.newKFactorLabel')}</span>
                  <span className="text-sm font-bold text-emerald-700">{t('customer.settings.wizard.pulsePerLiter', { value: kFactor })}</span>
                </div>
                <div>
                  <span className="text-[10px] font-black tracking-wider text-on-surface-variant block uppercase">{t('customer.settings.wizard.step4.multiplierLabel')}</span>
                  <span className="text-sm font-bold text-primary">{t('customer.settings.wizard.multiplierValue', { value: calibrationMultiplier })}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setCalibState('IDLE')}
                className="px-6 py-2.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface font-mono text-xs font-bold uppercase tracking-wider rounded-lg transition-colors cursor-pointer"
              >
                {t('customer.settings.wizard.step4.restartButton')}
              </button>
            </div>
          )}

        </div>
      ) : (
        <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6 flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-green-500/10 border border-green-500/20 text-emerald-700 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black text-on-surface font-mono uppercase tracking-wider">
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
      <form onSubmit={handleManualSave} className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6 space-y-6">

        {/* Manuel Çarpan Ayarı (Sadece Yönetici Modunda Görünür) */}
        {isManagerMode && (
          <div className="space-y-4">
            <h3 className="text-xs font-black text-primary uppercase font-mono tracking-[0.15em] border-b border-outline-variant/10 pb-2.5 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-primary-container" />
              <span>{t('customer.settings.manualSection.title')}</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <label className="text-xs font-mono font-bold text-on-surface-variant block">
                  {t('customer.settings.manualSection.multiplierLabel')}
                </label>
                <input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  max="10.0000"
                  value={manualMultiplier}
                  onChange={(e) => setManualMultiplier(Number(e.target.value))}
                  className="w-full bg-surface-container-lowest border border-outline-variant/20 text-primary font-mono text-base font-bold rounded-lg p-3 outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
                />
              </div>
              <div className="text-xs text-on-surface-variant/80 font-mono space-y-1 bg-surface-container-lowest p-4 rounded-lg border border-outline-variant/20">
                <span className="text-primary font-bold block">{t('customer.settings.manualSection.tipHeading')}</span>
                <p>{t('customer.settings.manualSection.tipText')}</p>
              </div>
            </div>
          </div>
        )}

        {/* Otomatik Alarm Kanalları */}
        <div className="space-y-4 pt-4 border-t border-outline-variant/10">
          <h3 className="text-xs font-black text-primary uppercase font-mono tracking-[0.15em] border-b border-outline-variant/10 pb-2.5">
            {t('customer.settings.alertsSection.title')}
          </h3>

          <div className="space-y-3">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={smsAlerts}
                onChange={(e) => setSmsAlerts(e.target.checked)}
                className="w-4 h-4 accent-primary-container"
              />
              <span className="text-xs font-mono text-on-surface">
                {t('customer.settings.alertsSection.smsLabel')}
              </span>
            </label>

            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={emailAlerts}
                onChange={(e) => setEmailAlerts(e.target.checked)}
                className="w-4 h-4 accent-primary-container"
              />
              <span className="text-xs font-mono text-on-surface">
                {t('customer.settings.alertsSection.emailLabel')}
              </span>
            </label>
          </div>
        </div>

        <div className="pt-4 border-t border-outline-variant/10 flex justify-end">
          <button
            type="submit"
            className="px-6 py-3 bg-primary-container text-on-primary-container hover:bg-primary font-black rounded-lg text-xs uppercase tracking-widest transition-all active:scale-95 cursor-pointer shadow-lg shadow-primary-container/10"
          >
            {t('customer.settings.manualSection.saveButton')}
          </button>
        </div>

      </form>

      {/* Confirmation Warning Modal */}
      {showConfirmModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-low border border-primary-container/40 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">

            <div className="flex items-center gap-3 text-primary-container">
              <div className="w-10 h-10 rounded-xl bg-primary-container/10 border border-primary-container/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-sm text-on-surface uppercase font-mono tracking-wide">
                  {t('customer.settings.confirmModal.title')}
                </h3>
                <span className="text-[10px] text-primary font-mono">{t('customer.settings.confirmModal.subtitle')}</span>
              </div>
            </div>

            <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-xl p-4 space-y-3 text-xs text-on-surface-variant font-mono">
              <p className="leading-relaxed">
                <Trans
                  i18nKey="customer.settings.confirmModal.description"
                  components={{
                    strong: <strong className="text-emerald-700" />,
                    highlight: <span className="text-primary" />
                  }}
                />
              </p>
              <div className="p-2.5 bg-primary-container/10 border border-primary-container/30 rounded-lg text-[11px] text-primary font-bold">
                {t('customer.settings.confirmModal.warning')}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface font-mono text-xs rounded-lg transition-colors cursor-pointer font-bold uppercase tracking-wider"
              >
                {t('customer.settings.confirmModal.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowConfirmModal(false);
                  handleStartCalibration();
                }}
                className="px-5 py-2.5 bg-primary-container text-on-primary-container hover:bg-primary font-black rounded-lg text-xs uppercase tracking-widest transition-all active:scale-95 cursor-pointer shadow-lg shadow-primary-container/10 flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{t('customer.settings.confirmModal.confirm')}</span>
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};


