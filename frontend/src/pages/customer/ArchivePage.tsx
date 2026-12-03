import React, { useState } from 'react';
import { Clock, Info, CloudDownload, RefreshCw, Archive, Package, Download } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatDate, formatTime } from '../../utils/format';

interface CustomArchive {
  id: string;
  name: string;
  type: 'MANUEL' | 'OTOMATİK';
  date: string;
  size: string;
  records: string;
  fileFormat: string;
}

export const ArchivePage: React.FC = () => {
  const { transactions, showToast } = useApp();
  const [selectedYear, setSelectedYear] = useState('2026');
  const [autoArchiveDays, setAutoArchiveDays] = useState('30');
  const [isArchiving, setIsArchiving] = useState(false);
  const [archiveProgressText, setArchiveProgressText] = useState('');

  // Initial archives list
  const [archivesList, setArchivesList] = useState<CustomArchive[]>([
    {
      id: 'arc-1',
      name: 'Ağustos 2026 İkmal & Sensör Otomatik Arşivi',
      type: 'OTOMATİK',
      date: '2026-08-01 00:00',
      size: '3.4 MB',
      records: '142 Kayıt',
      fileFormat: 'csv'
    },
    {
      id: 'arc-2',
      name: 'Temmuz 2026 E-İrsaliye Toplu Arşivi',
      type: 'OTOMATİK',
      date: '2026-07-01 00:00',
      size: '2.1 MB',
      records: '98 Fatura',
      fileFormat: 'json'
    },
    {
      id: 'arc-3',
      name: 'Haziran 2026 LoRa RAW Telemetri Logları',
      type: 'OTOMATİK',
      date: '2026-06-01 00:00',
      size: '12.8 MB',
      records: '1.2M Ham Sensör Verisi',
      fileFormat: 'log'
    }
  ]);

  const downloadFile = (filename: string, content: string, type: string, toastMsg: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(toastMsg);
  };

  // Trigger manual archiving on demand
  const handleTriggerManualArchive = () => {
    setIsArchiving(true);
    setArchiveProgressText('İkmal veritabanı kayıtları taranıyor...');

    setTimeout(() => {
      setArchiveProgressText('Telemetri sensör lojları ve e-irsaliyeler paketleniyor...');
    }, 800);

    setTimeout(() => {
      setArchiveProgressText('Şifreli ZIP paketi oluşturuluyor ve indeksleniyor...');
    }, 1600);

    setTimeout(() => {
      const now = new Date();
      const timestampStr = now.toISOString().replace('T', ' ').substring(0, 16);
      const newArc: CustomArchive = {
        id: 'arc-' + Date.now(),
        name: `Manuel Anlık Arşiv - ${formatDate(now)} (${formatTime(now)})`,
        type: 'MANUEL',
        date: timestampStr,
        size: '4.8 MB',
        records: `${transactions.length} İkmal + Telemetri Logu`,
        fileFormat: 'zip'
      };

      setArchivesList(prev => [newArc, ...prev]);
      setIsArchiving(false);
      setArchiveProgressText('');
      showToast('Manuel veri arşivleme başarıyla tamamlandı ve pakete eklendi!');
    }, 2400);
  };

  // Calculate next run text
  const getNextArchiveText = () => {
    const days = Number(autoArchiveDays);
    if (days === 7) return 'Sonraki Otomatik Arşiv: 7 Gün Sonra (Haftalık Pazartesi 00:00)';
    if (days === 15) return 'Sonraki Otomatik Arşiv: 15 Gün Sonra (1. ve 15. Günler)';
    if (days === 30) return 'Sonraki Otomatik Arşiv: 30 Gün Sonra (Her Ayın 1\'i 00:00)';
    if (days === 90) return 'Sonraki Otomatik Arşiv: 90 Gün Sonra (Çeyreklik Dönem)';
    return `${days} Günde Bir`;
  };

  return (
    <div className="space-y-8">
      {/* HEADER & YEAR SELECT */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-black font-mono text-primary uppercase tracking-[0.2em] block mb-1">
            DİJİTAL ARŞİV
          </span>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase">
            VERİ ARŞİVLEME & GEÇMİŞ RAPORLAR
          </h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">
              Mali yıl bazlı ikmal verileri, geçmiş telemetri logları, e-İrsaliye dökümleri ve isteğe bağlı manuel yedekleme.
            </p>
          </div>
        </div>

        <select
          value={selectedYear}
          onChange={(e) => setSelectedYear(e.target.value)}
          className="bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs font-mono font-bold rounded-lg px-4 py-3 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all shrink-0"
        >
          <option value="2026" className="bg-surface-container-low text-on-surface">2026 Mali Yılı</option>
          <option value="2025" className="bg-surface-container-low text-on-surface">2025 Mali Yılı</option>
          <option value="2024" className="bg-surface-container-low text-on-surface">2024 Mali Yılı</option>
        </select>
      </div>

      {/* AUTOMATIC ARCHIVE FREQUENCY & MANUAL TRIGGER PANEL */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* CONFIG: Automatic Frequency */}
        <div className="bg-surface-container-low border border-outline-variant/10 p-6 rounded-xl space-y-4 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-primary">
              <Clock className="w-5 h-5 shrink-0" />
              <h3 className="font-black text-xs uppercase tracking-[0.15em]">Otomatik Arşiv Sıklığı</h3>
            </div>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              Sistem varsayılan olarak seçtiğiniz periyotta tüm ikmal kayıtlarını, pompa telemetrisini ve e-irsaliyeleri otomatik olarak arşiv paketine dönüştürür.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            <div>
              <label className="text-[10px] font-mono font-black uppercase tracking-wider text-on-surface-variant block mb-1.5">
                Otomatik Arşiv Periyodu (Kaç Günde Bir?)
              </label>
              <select
                value={autoArchiveDays}
                onChange={(e) => {
                  setAutoArchiveDays(e.target.value);
                  showToast(`Otomatik arşiv periyodu ${e.target.value} gün olarak güncellendi.`);
                }}
                className="w-full bg-surface-container-lowest border border-outline-variant/20 text-primary text-xs font-mono font-bold rounded-lg p-3 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
              >
                <option value="7" className="bg-surface-container-low text-on-surface">7 Günde Bir (Haftalık Arşivleme)</option>
                <option value="15" className="bg-surface-container-low text-on-surface">15 Günde Bir (Yarı Aylık Arşivleme)</option>
                <option value="30" className="bg-surface-container-low text-on-surface">30 Günde Bir (Aylık Standart - Varsayılan)</option>
                <option value="90" className="bg-surface-container-low text-on-surface">90 Günde Bir (Çeyreklik Dönemlik)</option>
              </select>
            </div>

            <div className="bg-surface-container-lowest border border-outline-variant/20 p-3 rounded-lg font-mono text-[11px] text-emerald-700 flex items-center gap-2">
              <Info className="w-4 h-4 shrink-0" />
              <span>{getNextArchiveText()}</span>
            </div>
          </div>
        </div>

        {/* ACTION: Manual Archiving On Demand */}
        <div className="lg:col-span-2 bg-surface-container-low border border-outline-variant/10 p-6 rounded-xl space-y-4 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-primary">
                <CloudDownload className="w-5 h-5 shrink-0" />
                <h3 className="font-black text-xs uppercase tracking-[0.15em]">İsteğe Bağlı Anlık Manuel Arşivleme</h3>
              </div>
              <span className="bg-primary-container/10 border border-primary/20 text-primary text-[10px] font-mono font-black px-2.5 py-1 rounded uppercase tracking-wider shrink-0">
                ANINDA TETİKLEME
              </span>
            </div>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              Otomatik arşiv periyodunu beklemeden istediğiniz an tek tıkla mevcut tüm aktif sistem verilerini (ikmal hareketleri, pompa logları, şoför yetkileri ve irsaliyeler) paketleyip indirebilirsiniz.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            {isArchiving ? (
              <div className="bg-surface-container-lowest border border-primary/30 p-4 rounded-xl space-y-2.5 animate-pulse">
                <div className="flex items-center gap-3 text-primary">
                  <RefreshCw className="w-5 h-5 animate-spin shrink-0" />
                  <span className="font-mono text-xs font-bold">{archiveProgressText}</span>
                </div>
                <div className="w-full bg-surface-container-highest h-2 rounded-full overflow-hidden">
                  <div className="bg-primary-container h-full w-2/3 animate-pulse"></div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center gap-3">
                <button
                  onClick={handleTriggerManualArchive}
                  className="w-full sm:w-auto px-6 py-3.5 bg-primary-container text-on-primary-container hover:bg-primary font-black text-xs uppercase tracking-widest rounded-lg transition-all active:scale-95 cursor-pointer shadow-lg shadow-primary-container/10 flex items-center justify-center gap-2 shrink-0"
                >
                  <Archive className="w-4 h-4" />
                  <span>ŞİMDİ MANUEL ARŞİV OLUŞTUR</span>
                </button>

                <p className="text-[11px] font-mono text-on-surface-variant text-center sm:text-left">
                  * Oluşturulan arşiv paketleri aşağıdaki listede anında indirmeye hazır hale getirilir.
                </p>
              </div>
            )}
          </div>
        </div>

      </div>

      {/* ARCHIVE PACKAGES LIST */}
      <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-outline-variant/10 pb-4">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5 text-primary shrink-0" />
            <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em]">
              Mevcut Arşiv Paketleri ({archivesList.length})
            </h3>
          </div>
          <span className="text-xs font-mono font-bold text-on-surface-variant">Mali Yıl: {selectedYear}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {archivesList.map((arc) => (
            <div
              key={arc.id}
              className="bg-surface-container-lowest border border-outline-variant/20 hover:border-primary/40 rounded-xl p-5 space-y-3 transition-colors flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[10px] font-mono font-black px-2 py-0.5 rounded border ${
                    arc.type === 'MANUEL'
                      ? 'bg-green-500/10 border-green-500/20 text-emerald-700'
                      : 'bg-primary-container/10 border-primary/20 text-primary'
                  }`}>
                    {arc.type} ARŞİV
                  </span>
                  <span className="text-[10px] font-mono text-on-surface-variant">{arc.date}</span>
                </div>

                <h4 className="text-xs font-bold text-on-surface leading-snug line-clamp-2">
                  {arc.name}
                </h4>

                <div className="flex items-center justify-between text-[11px] font-mono text-on-surface-variant pt-1">
                  <span>{arc.records}</span>
                  <span className="font-bold text-on-surface">{arc.size}</span>
                </div>
              </div>

              <button
                onClick={() => downloadFile(
                  `${arc.id}-${selectedYear}.${arc.fileFormat}`,
                  `Tarih,Plaka,Litre,Santiye\n2026-08-01,34 BKT 19,450,Gebze Ana Santiye\n2026-08-02,06 KMY 88,280,Silivri Tesisleri\n[Arsiv Tipi: ${arc.type} | Kayit: ${arc.records}]`,
                  'text/csv',
                  `${arc.name} indirildi`
                )}
                className="w-full py-2.5 bg-surface-container-low hover:bg-surface-bright text-primary hover:text-on-surface text-xs font-bold font-mono rounded-lg border border-outline-variant/20 transition-colors cursor-pointer flex items-center justify-center gap-2 mt-2"
              >
                <Download className="w-4 h-4" />
                <span>PAKETİ İNDİR (.{arc.fileFormat.toUpperCase()})</span>
              </button>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
};

