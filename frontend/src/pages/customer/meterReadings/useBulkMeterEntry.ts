import { useMemo, useState } from 'react';
import { ShowToast } from '../../../context/appContextTypes';
import { useEscapeToClose } from '../../../hooks/useEscapeToClose';
import { BulkMeterReadingItem, recordMeterReadingsBulk } from '../../../hooks/useMeterReadings';
import { t } from '../../../i18n';
import { BulkMeterResultRow } from '../../../types';

interface UseBulkMeterEntryDeps {
  periodLabel: string;
  showToast: ShowToast;
  loadMissing: (period: string) => Promise<void>;
}

/** Toplu sayaç girişi: tablo yapıştırma ve önizleme (FE-813). */
export function useBulkMeterEntry({ periodLabel, showToast, loadMissing }: UseBulkMeterEntryDeps) {
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  useEscapeToClose(() => setIsBulkModalOpen(false), isBulkModalOpen);
  const [bulkPasteText, setBulkPasteText] = useState('');
  const [bulkResults, setBulkResults] = useState<BulkMeterResultRow[] | null>(null);
  const [isBulkSaving, setIsBulkSaving] = useState(false);

  // FE-813 Kapsam: "Toplu giriş: tablo yapıştırma." Excel'den kopyalanan
  // satırlar TAB (veya virgül) ayraçlı gelir — "PLAKA<TAB>DEĞER" biçimi
  // beklenir. Backend'in POST /meter-readings/bulk'u ZATEN varken (JSON
  // array alıyor) burada SADECE istemci tarafı ayrıştırma eklendi — yeni
  // bir backend parse/CSV ucu İCAT EDİLMEDİ (FUEL-403.1'in strapping-table
  // CSV ucundan FARKLI olarak, çünkü bulk endpoint zaten yapılandırılmış
  // JSON alıyor, ham metin DEĞİL).
  const parseBulkPaste = (text: string): BulkMeterReadingItem[] => {
    return text
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean)
      .map(line => {
        const parts = line.split(/\t|,/).map(p => p.trim());
        return { vehiclePlate: parts[0], value: Number(parts[1]), periodLabel };
      })
      .filter(item => item.vehiclePlate && !Number.isNaN(item.value));
  };

  const bulkPreview = useMemo(() => parseBulkPaste(bulkPasteText), [bulkPasteText, periodLabel]);

  const handleBulkSave = async () => {
    if (bulkPreview.length === 0) return;
    setIsBulkSaving(true);
    try {
      const result = await recordMeterReadingsBulk(bulkPreview);
      setBulkResults(result.rows);
      showToast(t('customer.meterReadings.bulk.savedToast', { accepted: result.accepted, total: result.total, count: result.total }));
      await loadMissing(periodLabel);
    } catch (err: any) {
      showToast(t('customer.meterReadings.bulk.saveErrorToast', { message: err.message }), 'error');
    } finally {
      setIsBulkSaving(false);
    }
  };

  return {
    isBulkModalOpen,
    setIsBulkModalOpen,
    bulkPasteText,
    setBulkPasteText,
    bulkResults,
    setBulkResults,
    isBulkSaving,
    bulkPreview,
    handleBulkSave
  };
}

export type UseBulkMeterEntryState = ReturnType<typeof useBulkMeterEntry>;
