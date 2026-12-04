import { useState } from 'react';
import { formatNumber } from '../../utils/format';
import { ShowToast } from '../appContextTypes';

interface Deps {
  showToast: ShowToast;
}

/** EEPROM Persistent Calibration State (Default: 100.0 Pulse/Litre, Multiplier: 1.0) */
export function useEepromCalibration({ showToast }: Deps) {
  const [kFactor, setKFactor] = useState<number>(() => {
    const saved = localStorage.getItem('YAKIT_EEPROM_K_FACTOR');
    return saved ? parseFloat(saved) : 100.0;
  });

  const [calibrationMultiplier, setCalibrationMultiplier] = useState<number>(() => {
    const saved = localStorage.getItem('YAKIT_EEPROM_MULTIPLIER');
    return saved ? parseFloat(saved) : 1.0;
  });

  const calculateCalibratedLiters = (rawAmount: number): number => {
    return Number((rawAmount * calibrationMultiplier).toFixed(2));
  };

  const saveEEPROMCalibration = (newKFactor: number, newMultiplier: number) => {
    setKFactor(newKFactor);
    setCalibrationMultiplier(newMultiplier);
    localStorage.setItem('YAKIT_EEPROM_K_FACTOR', newKFactor.toString());
    localStorage.setItem('YAKIT_EEPROM_MULTIPLIER', newMultiplier.toString());

    showToast(`Yeni K-Faktörü (${formatNumber(newKFactor, { digits: 2 })} Pulse/L) EEPROM/Flash hafızaya yazıldı! Cihaz kapansa da saklanır.`, 'success');
  };

  return { kFactor, calibrationMultiplier, setCalibrationMultiplier, calculateCalibratedLiters, saveEEPROMCalibration };
}
