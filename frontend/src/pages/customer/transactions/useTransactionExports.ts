import { useState } from 'react';
import { ShowToast } from '../../../context/appContextTypes';
import { fetchAllFilteredTransactions } from '../../../hooks/useTransactionsQuery';
import { t } from '../../../i18n';
import { FuelTransaction } from '../../../types';
import { downloadAuthenticatedFile } from '../../../utils/api';
import { exportToExcelWithTotals } from '../../../utils/excelExporter';

interface UseTransactionExportsDeps {
  startDate: string;
  endDate: string;
  siteFilter: string;
  debouncedVehicleFilter: string;
  driverFilter: string;
  tankFilter: string;
  pumpStatusFilter: string;
  selectedType: string;
  debouncedSearchTerm: string;
  showToast: ShowToast;
}

export function useTransactionExports({
  startDate,
  endDate,
  siteFilter,
  debouncedVehicleFilter,
  driverFilter,
  tankFilter,
  pumpStatusFilter,
  selectedType,
  debouncedSearchTerm,
  showToast
}: UseTransactionExportsDeps) {
  // Export Loading State — hangi formatın o an hazırlandığını da taşır,
  // böylece sadece tıklanan buton spinner gösterir, diğer ikisi disabled kalır.
  const [isExportingFormat, setIsExportingFormat] = useState<'xlsx' | 'csv' | 'pdf' | null>(null);

  // Section 6.3 Real Excel Export with SheetJS & Auto-Calculated Totals.
  // Ekranda görünen tek sayfa değil, filtreye uyan TÜM kayıtlar dışa
  // aktarılıyor — bkz. fetchAllFilteredTransactions (birden fazla sayfa
  // isteğini birleştirir). BİLİNÇLİ OLARAK dokunulmadı/değiştirilmedi: zaten
  // var olan, REP-701'in sabit sütun kümesinden DAHA ZENGİN (Debi Hızı, RFID
  // Onayı) bir export — REP-701'e geçmek bu sütunları KAYBEDERDİ.
  const handleExportExcel = async () => {
    setIsExportingFormat('xlsx');
    try {
      const allFiltered = await fetchAllFilteredTransactions({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        siteName: siteFilter !== 'TÜMÜ' ? siteFilter : undefined,
        vehiclePlate: debouncedVehicleFilter || undefined,
        driverName: driverFilter !== 'TÜMÜ' ? driverFilter : undefined,
        tankName: tankFilter !== 'TÜMÜ' ? tankFilter : undefined,
        pumpStatus: pumpStatusFilter !== 'TÜMÜ' ? (pumpStatusFilter as any) : undefined,
        type: selectedType !== 'TÜMÜ' ? (selectedType as any) : undefined,
        search: debouncedSearchTerm || undefined
      });

      const today = new Date().toISOString().split('T')[0];
      const filename = `yakit-hareketleri_${today}.xlsx`;

      await exportToExcelWithTotals<FuelTransaction>({
        data: allFiltered,
        sheetName: t('customer.transactions.export.sheetName'),
        filename,
        totalLabelColumnIndex: 0,
        totalLabel: t('customer.transactions.export.grandTotal'),
        columns: [
          { header: t('customer.transactions.export.cols.date'), key: tx => tx.timestamp.split(' ')[0] || tx.timestamp, width: 14 },
          { header: t('customer.transactions.export.cols.time'), key: tx => tx.timestamp.split(' ')[1] || '', width: 10 },
          { header: t('customer.transactions.export.cols.site'), key: 'siteName', width: 22 },
          { header: t('customer.transactions.export.cols.plate'), key: 'vehiclePlate', width: 16 },
          { header: t('customer.transactions.export.cols.driver'), key: 'driverName', width: 20 },
          { header: t('customer.transactions.export.cols.tank'), key: 'tankName', width: 24 },
          { header: t('customer.transactions.export.cols.flowRate'), key: 'flowRateLpm', width: 16 },
          { header: t('customer.transactions.export.cols.type'), key: 'type', width: 16 },
          { header: t('customer.transactions.export.cols.rfidAuth'), key: tx => tx.rfidAuth ? t('customer.transactions.export.rfidSuccess') : t('customer.transactions.export.rfidManual'), width: 14 },
          { header: t('customer.transactions.export.cols.pumpStatus'), key: 'pumpStatus', width: 16 },
          { header: t('customer.transactions.export.cols.amountLiters'), key: 'amountLiters', isTotalable: true, format: 'number', width: 22 }
        ]
      });
    } catch (err: any) {
      showToast(t('customer.transactions.export.excelError', { message: err.message }), 'error');
    } finally {
      setIsExportingFormat(null);
    }
  };

  // FE-812 AC: "Excel/CSV/PDF export" + "Export işlemi kullanıcıyı
  // bloklamamalıdır." CSV/PDF YENİ eklendi — REP-703'ün zaten var olan, test
  // edilmiş /reports/rep-711/export ucunu (REP-711) doğrudan kullanır: tek,
  // sunucu taraflı STREAMED bir istek (üstteki Excel'in sayfa-sayfa yeniden
  // çekmesinden daha verimli), buton bu sırada devre dışı+spinner gösterir
  // ama render thread'i DONDURMAZ (async fetch).
  //
  // KAPSAM UYARLAMASI (disclosed): "büyük export'ta arka plan bilgilendirmesi"
  // AC'si bir iş kuyruğu + daha sonra bildirim (push/e-posta) ima ediyor —
  // bu kod tabanında (başka HİÇBİR export'ta da, bkz. src/index.ts'teki
  // "BullMQ yok" yorumları) böyle bir arka plan kuyruk altyapısı YOK; ayrı,
  // büyük bir backend projesi olurdu. Burada "bloklamama" AC'sinin
  // karşılandığı biçim: tek async istek + devre dışı buton + spinner + bitince
  // toast (PDF zaten REP-703 tarafında 2000 satır üstünde 400 ile reddedilip
  // CSV'ye yönlendiriliyor — bkz. reports/pdfExport.ts).
  const handleExportReport = async (format: 'csv' | 'pdf') => {
    setIsExportingFormat(format);
    try {
      const params = new URLSearchParams({ format });
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      if (siteFilter !== 'TÜMÜ') params.set('siteName', siteFilter);
      if (debouncedVehicleFilter) params.set('vehiclePlate', debouncedVehicleFilter);
      if (driverFilter !== 'TÜMÜ') params.set('driverName', driverFilter);
      if (tankFilter !== 'TÜMÜ') params.set('tankName', tankFilter);
      if (pumpStatusFilter !== 'TÜMÜ') params.set('pumpStatus', pumpStatusFilter);
      if (selectedType !== 'TÜMÜ') params.set('type', selectedType);

      const today = new Date().toISOString().split('T')[0];
      await downloadAuthenticatedFile(`/reports/rep-711/export?${params.toString()}`, `ikmal-hareketleri_${today}.${format}`);
      showToast(t('customer.transactions.export.fileDownloaded', { format: format.toUpperCase() }));
    } catch (err: any) {
      showToast(t('customer.transactions.export.fileError', { format: format.toUpperCase(), message: err.message }), 'error');
    } finally {
      setIsExportingFormat(null);
    }
  };

  return { isExportingFormat, handleExportExcel, handleExportReport };
}
