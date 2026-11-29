import { useState } from 'react';
import { ShowToast } from '../../../context/appContextTypes';
import { fetchAllFilteredTransactions } from '../../../hooks/useTransactionsQuery';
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

      exportToExcelWithTotals<FuelTransaction>({
        data: allFiltered,
        sheetName: 'Yakıt Hareketleri',
        filename,
        totalLabelColumnIndex: 0,
        totalLabel: 'GENEL TOPLAM',
        columns: [
          { header: 'İkmal Tarihi', key: t => t.timestamp.split(' ')[0] || t.timestamp, width: 14 },
          { header: 'Saat', key: t => t.timestamp.split(' ')[1] || '', width: 10 },
          { header: 'Şantiye Adı', key: 'siteName', width: 22 },
          { header: 'Araç Plakası', key: 'vehiclePlate', width: 16 },
          { header: 'Şoför Ad Soyad', key: 'driverName', width: 20 },
          { header: 'Çekilen Tank', key: 'tankName', width: 24 },
          { header: 'Debi Hızı (L/dk)', key: 'flowRateLpm', width: 16 },
          { header: 'İkmal Tipi', key: 'type', width: 16 },
          { header: 'RFID Onayı', key: t => t.rfidAuth ? 'Başarılı' : 'Manuel / Yok', width: 14 },
          { header: 'Pompa Durumu', key: 'pumpStatus', width: 16 },
          { header: 'Alınan Miktar (Litre)', key: 'amountLiters', isTotalable: true, format: 'number', width: 22 }
        ]
      });
    } catch (err: any) {
      showToast(`Excel dışa aktarımı sırasında hata: ${err.message}`, 'error');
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
      showToast(`${format.toUpperCase()} dosyası indirildi.`);
    } catch (err: any) {
      showToast(`${format.toUpperCase()} dışa aktarımı sırasında hata: ${err.message}`, 'error');
    } finally {
      setIsExportingFormat(null);
    }
  };

  return { isExportingFormat, handleExportExcel, handleExportReport };
}
