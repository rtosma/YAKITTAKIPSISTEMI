import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext';
import { formatDate, formatTime } from '../../utils/format';

interface CustomArchive {
  id: string;
  name: string;
  nameKey?: string;
  type: 'MANUEL' | 'OTOMATİK';
  date: string;
  size: string;
  records: string;
  recordsKey?: string;
  recordsCount?: number;
  fileFormat: string;
}

export const ArchivePage: React.FC = () => {
  const { t } = useTranslation();
  const { transactions, showToast } = useApp();
  const [selectedYear, setSelectedYear] = useState('2026');
  const [autoArchiveDays, setAutoArchiveDays] = useState('30');
  const [isArchiving, setIsArchiving] = useState(false);
  const [archiveProgressText, setArchiveProgressText] = useState('');

  // Initial archives list
  const [archivesList, setArchivesList] = useState<CustomArchive[]>([
    {
      id: 'arc-1',
      name: '',
      nameKey: 'customer.archive.initial.arc1Name',
      type: 'OTOMATİK',
      date: '2026-08-01 00:00',
      size: '3.4 MB',
      records: '',
      recordsKey: 'customer.archive.initial.arc1Records',
      recordsCount: 142,
      fileFormat: 'csv'
    },
    {
      id: 'arc-2',
      name: '',
      nameKey: 'customer.archive.initial.arc2Name',
      type: 'OTOMATİK',
      date: '2026-07-01 00:00',
      size: '2.1 MB',
      records: '',
      recordsKey: 'customer.archive.initial.arc2Records',
      recordsCount: 98,
      fileFormat: 'json'
    },
    {
      id: 'arc-3',
      name: '',
      nameKey: 'customer.archive.initial.arc3Name',
      type: 'OTOMATİK',
      date: '2026-06-01 00:00',
      size: '12.8 MB',
      records: '',
      recordsKey: 'customer.archive.initial.arc3Records',
      fileFormat: 'log'
    }
  ]);

  const getArchiveName = (arc: CustomArchive) => (arc.nameKey ? t(arc.nameKey) : arc.name);
  const getArchiveRecords = (arc: CustomArchive) =>
    arc.recordsKey
      ? t(arc.recordsKey, arc.recordsCount !== undefined ? { count: arc.recordsCount } : undefined)
      : arc.records;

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
    setArchiveProgressText(t('customer.archive.progress.scanning'));

    setTimeout(() => {
      setArchiveProgressText(t('customer.archive.progress.packaging'));
    }, 800);

    setTimeout(() => {
      setArchiveProgressText(t('customer.archive.progress.zipping'));
    }, 1600);

    setTimeout(() => {
      const now = new Date();
      const timestampStr = now.toISOString().replace('T', ' ').substring(0, 16);
      const newArc: CustomArchive = {
        id: 'arc-' + Date.now(),
        name: t('customer.archive.manualArchiveName', { date: formatDate(now), time: formatTime(now) }),
        type: 'MANUEL',
        date: timestampStr,
        size: '4.8 MB',
        records: t('customer.archive.manualArchiveRecords', { count: transactions.length }),
        fileFormat: 'zip'
      };

      setArchivesList(prev => [newArc, ...prev]);
      setIsArchiving(false);
      setArchiveProgressText('');
      showToast(t('customer.archive.toast.manualCompleted'));
    }, 2400);
  };

  // Calculate next run text
  const getNextArchiveText = () => {
    const days = Number(autoArchiveDays);
    if (days === 7) return t('customer.archive.nextRun.weekly');
    if (days === 15) return t('customer.archive.nextRun.biweekly');
    if (days === 30) return t('customer.archive.nextRun.monthly');
    if (days === 90) return t('customer.archive.nextRun.quarterly');
    return t('customer.archive.nextRun.customDays', { count: days });
  };

  return (
    <div className="space-y-6">
      {/* HEADER & YEAR SELECT */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl">
        <div className="space-y-1">
          <span className="text-xs font-mono font-bold text-[#ffdca1] uppercase tracking-widest block">
            {t('customer.archive.eyebrow')}
          </span>
          <h1 className="text-2xl font-black text-[#e5e2e1] uppercase tracking-tight">
            {t('customer.archive.title')}
          </h1>
          <p className="text-xs text-[#d5c4ab]">
            {t('customer.archive.subtitle')}
          </p>
        </div>

        <select
          value={selectedYear}
          onChange={(e) => setSelectedYear(e.target.value)}
          className="bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs font-mono rounded-xl p-3 focus:outline-none focus:border-[#ffdca1]"
        >
          <option value="2026">{t('customer.archive.fiscalYearOption', { year: 2026 })}</option>
          <option value="2025">{t('customer.archive.fiscalYearOption', { year: 2025 })}</option>
          <option value="2024">{t('customer.archive.fiscalYearOption', { year: 2024 })}</option>
        </select>
      </div>

      {/* AUTOMATIC ARCHIVE FREQUENCY & MANUAL TRIGGER PANEL */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* CONFIG: Automatic Frequency */}
        <div className="bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl space-y-4 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center space-x-2 text-[#ffdca1]">
              <span className="material-symbols-outlined text-xl">schedule</span>
              <h3 className="font-extrabold text-xs uppercase tracking-wider">{t('customer.archive.autoConfig.title')}</h3>
            </div>
            <p className="text-xs text-[#d5c4ab] leading-relaxed">
              {t('customer.archive.autoConfig.description')}
            </p>
          </div>

          <div className="space-y-3 pt-2">
            <div>
              <label className="text-[11px] font-mono text-[#d5c4ab] font-bold block mb-1">
                {t('customer.archive.autoConfig.periodLabel')}
              </label>
              <select
                value={autoArchiveDays}
                onChange={(e) => {
                  setAutoArchiveDays(e.target.value);
                  showToast(t('customer.archive.toast.periodUpdated', { count: Number(e.target.value) }));
                }}
                className="w-full bg-[#131313] border border-[#353535] text-[#ffdca1] text-xs font-mono font-bold rounded-xl p-3 focus:outline-none focus:border-[#ffdca1]"
              >
                <option value="7">{t('customer.archive.autoConfig.options.weekly')}</option>
                <option value="15">{t('customer.archive.autoConfig.options.biweekly')}</option>
                <option value="30">{t('customer.archive.autoConfig.options.monthly')}</option>
                <option value="90">{t('customer.archive.autoConfig.options.quarterly')}</option>
              </select>
            </div>

            <div className="bg-[#20201f] border border-[#353535] p-3 rounded-xl font-mono text-[11px] text-[#a1e8a2] flex items-center space-x-2">
              <span className="material-symbols-outlined text-base shrink-0">info</span>
              <span>{getNextArchiveText()}</span>
            </div>
          </div>
        </div>

        {/* ACTION: Manual Archiving On Demand */}
        <div className="lg:col-span-2 bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl space-y-4 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2 text-[#ffdca1]">
                <span className="material-symbols-outlined text-xl">cloud_download</span>
                <h3 className="font-extrabold text-xs uppercase tracking-wider">{t('customer.archive.manualSection.title')}</h3>
              </div>
              <span className="bg-[#ffdca1]/15 border border-[#ffdca1]/30 text-[#ffdca1] text-[10px] font-mono font-bold px-2.5 py-1 rounded-full">
                {t('customer.archive.manualSection.badge')}
              </span>
            </div>
            <p className="text-xs text-[#d5c4ab] leading-relaxed">
              {t('customer.archive.manualSection.description')}
            </p>
          </div>

          <div className="space-y-3 pt-2">
            {isArchiving ? (
              <div className="bg-[#20201f] border border-[#ffdca1]/40 p-4 rounded-xl space-y-2 animate-pulse">
                <div className="flex items-center space-x-3 text-[#ffdca1]">
                  <span className="material-symbols-outlined text-2xl animate-spin">sync</span>
                  <span className="font-mono text-xs font-bold">{archiveProgressText}</span>
                </div>
                <div className="w-full bg-[#131313] h-2 rounded-full overflow-hidden">
                  <div className="bg-[#ffdca1] h-full w-2/3 animate-pulse"></div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center gap-3">
                <button
                  onClick={handleTriggerManualArchive}
                  className="w-full sm:w-auto px-6 py-3.5 bg-[#ffdca1] hover:bg-[#ffe3b3] text-[#412d00] font-black text-xs rounded-xl transition-all cursor-pointer shadow-lg flex items-center justify-center space-x-2 shrink-0"
                >
                  <span className="material-symbols-outlined text-lg">archive</span>
                  <span>{t('customer.archive.manualSection.triggerButton')}</span>
                </button>

                <p className="text-[11px] font-mono text-[#d5c4ab] text-center sm:text-left">
                  {t('customer.archive.manualSection.note')}
                </p>
              </div>
            )}
          </div>
        </div>

      </div>

      {/* ARCHIVE PACKAGES LIST */}
      <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#353535] pb-4">
          <div className="flex items-center space-x-2">
            <span className="material-symbols-outlined text-[#ffdca1]">inventory_2</span>
            <h3 className="text-sm font-extrabold text-[#e5e2e1] uppercase tracking-wider">
              {t('customer.archive.packages.title', { count: archivesList.length })}
            </h3>
          </div>
          <span className="text-xs font-mono text-[#d5c4ab]">{t('customer.archive.packages.fiscalYearLabel', { year: selectedYear })}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {archivesList.map((arc) => {
            const arcName = getArchiveName(arc);
            const arcRecords = getArchiveRecords(arc);
            return (
              <div
                key={arc.id}
                className="bg-[#20201f] border border-[#353535] hover:border-[#ffdca1]/50 rounded-2xl p-5 space-y-3 transition-colors flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className={`text-[10px] font-mono font-black px-2 py-0.5 rounded border ${
                      arc.type === 'MANUEL'
                        ? 'bg-[#a1e8a2]/20 border-[#a1e8a2]/40 text-[#a1e8a2]'
                        : 'bg-[#ffdca1]/20 border-[#ffdca1]/40 text-[#ffdca1]'
                    }`}>
                      {t(`customer.archive.packages.typeBadge.${arc.type}`, { defaultValue: arc.type })}
                    </span>
                    <span className="text-[10px] font-mono text-[#d5c4ab]">{arc.date}</span>
                  </div>

                  <h4 className="text-xs font-bold text-[#e5e2e1] leading-snug line-clamp-2">
                    {arcName}
                  </h4>

                  <div className="flex items-center justify-between text-[11px] font-mono text-[#d5c4ab] pt-1">
                    <span>{arcRecords}</span>
                    <span className="font-bold text-[#e5e2e1]">{arc.size}</span>
                  </div>
                </div>

                <button
                  onClick={() => downloadFile(
                    `${arc.id}-${selectedYear}.${arc.fileFormat}`,
                    `Tarih,Plaka,Litre,Santiye\n2026-08-01,34 BKT 19,450,Gebze Ana Santiye\n2026-08-02,06 KMY 88,280,Silivri Tesisleri\n[Arsiv Tipi: ${arc.type} | Kayit: ${arcRecords}]`,
                    'text/csv',
                    t('customer.archive.toast.downloaded', { name: arcName })
                  )}
                  className="w-full py-2.5 bg-[#131313] hover:bg-[#282726] text-[#ffdca1] hover:text-[#e5e2e1] text-xs font-bold font-mono rounded-xl border border-[#353535] transition-colors cursor-pointer flex items-center justify-center space-x-2 mt-2"
                >
                  <span className="material-symbols-outlined text-base">download</span>
                  <span>{t('customer.archive.packages.downloadButton', { format: arc.fileFormat.toUpperCase() })}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

    </div>
  );
};

