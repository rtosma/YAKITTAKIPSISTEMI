import { useState } from 'react';
import { ShowToast } from '../../../context/appContextTypes';
import { useEscapeToClose } from '../../../hooks/useEscapeToClose';
import { fetchVehicleMeterReadings, formatSuspicionDetail, recordMeterReading } from '../../../hooks/useMeterReadings';
import { t } from '../../../i18n';
import { MeterReading, Vehicle } from '../../../types';

interface UseMeterHistoryDeps {
  showToast: ShowToast;
  loadMissing: (period: string) => Promise<void>;
  periodLabel: string;
}

/** Sayaç geçmişi ve düzeltme akışı (FE-813). */
export function useMeterHistory({ showToast, loadMissing, periodLabel }: UseMeterHistoryDeps) {
  const [historyVehicle, setHistoryVehicle] = useState<Vehicle | null>(null);
  useEscapeToClose(() => setHistoryVehicle(null), !!historyVehicle);
  const [historyRecords, setHistoryRecords] = useState<MeterReading[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  // FE-813 Kapsam: "Düzeltme geçmişinin görüntülenmesi." Backend APPEND-ONLY
  // (bir düzeltme eski satırı SİLMEZ) — correctsReadingId ile YENİ bir satır.
  const [correctingReadingId, setCorrectingReadingId] = useState<string | null>(null);
  const [correctionValue, setCorrectionValue] = useState('');
  const [isSavingCorrection, setIsSavingCorrection] = useState(false);
  // Canlı yakalanan bulgu: correctsReadingId VARKEN BİLE RES-903'ün BACKWARD/
  // ABSURD_JUMP kontrolü ATLANMAZ (yalnızca DUPLICATE_PERIOD atlanır) — bir
  // düzeltme de şüpheli sayılabilir, bu yüzden düzeltme formunun KENDİ
  // override-confirm'ı da var (ana giriş akışıyla AYNI desen).
  const [correctionSuspicion, setCorrectionSuspicion] = useState<{ reasons: string[]; detail: string } | null>(null);
  const [correctionOverrideReason, setCorrectionOverrideReason] = useState('');

  const openHistory = async (vehicle: Vehicle) => {
    setHistoryVehicle(vehicle);
    setIsLoadingHistory(true);
    try {
      setHistoryRecords(await fetchVehicleMeterReadings(vehicle.id));
    } catch (err: any) {
      showToast(t('customer.meterReadings.history.loadErrorToast', { message: err.message }), 'error');
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const handleSaveCorrection = async (reading: MeterReading, overrideReason?: string) => {
    const value = Number(correctionValue);
    if (!correctionValue || Number.isNaN(value) || value < 0 || !historyVehicle) return;
    setIsSavingCorrection(true);
    try {
      await recordMeterReading(historyVehicle.id, {
        value,
        periodLabel: reading.periodLabel,
        meterType: reading.meterType,
        correctsReadingId: reading.id,
        overrideReason
      });
      showToast(t('customer.meterReadings.history.correctionSavedToast'));
      setCorrectingReadingId(null);
      setCorrectionValue('');
      setCorrectionSuspicion(null);
      setCorrectionOverrideReason('');
      setHistoryRecords(await fetchVehicleMeterReadings(historyVehicle.id));
      await loadMissing(periodLabel);
    } catch (err: any) {
      if (err.details?.error === 'METER_READING_SUSPICIOUS') {
        setCorrectionSuspicion({ reasons: err.details.reasons, detail: formatSuspicionDetail(err.details.detail) });
      } else {
        showToast(t('customer.meterReadings.history.correctionErrorToast', { message: err.message }), 'error');
      }
    } finally {
      setIsSavingCorrection(false);
    }
  };

  const handleConfirmCorrectionOverride = async (reading: MeterReading) => {
    if (correctionOverrideReason.trim().length < 3) return;
    await handleSaveCorrection(reading, correctionOverrideReason.trim());
  };

  return {
    historyVehicle,
    setHistoryVehicle,
    historyRecords,
    isLoadingHistory,
    correctingReadingId,
    setCorrectingReadingId,
    correctionValue,
    setCorrectionValue,
    isSavingCorrection,
    correctionSuspicion,
    setCorrectionSuspicion,
    correctionOverrideReason,
    setCorrectionOverrideReason,
    openHistory,
    handleSaveCorrection,
    handleConfirmCorrectionOverride
  };
}

export type UseMeterHistoryState = ReturnType<typeof useMeterHistory>;
