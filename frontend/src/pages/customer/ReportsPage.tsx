import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext';
import { fetchReportCatalog } from '../../hooks/useReports';
import { DashboardDrilldown, ReportCatalogEntry } from '../../types';
import { CatalogTab } from './reports/CatalogTab';
import { DashboardTab } from './reports/DashboardTab';
import { SchedulesTab } from './reports/SchedulesTab';
import { ReportTab } from './reports/reportTabs';
import { useDashboardTab } from './reports/useDashboardTab';
import { useReportRunner } from './reports/useReportRunner';
import { useReportSchedules } from './reports/useReportSchedules';

/**
 * FE-816 — Rapor Merkezi (katalog, filtre, indirme, zamanlama, yönetici özeti).
 *
 * Backend (REP-703 ortak rapor çatısı: GET /reports, GET /reports/:id,
 * GET /reports/:id/export; REP-705 zamanlanmış gönderim: /report-schedules*;
 * REP-723 yönetici özet dashboard'u: GET /dashboard/executive) ZATEN TAMDI —
 * önceden frontend/src/pages altında "rapor" geçen tek şey TransactionsPage'in
 * tek bir bespoke rep-711 CSV/PDF export butonuydu. Bu sayfa 27 kayıtlı
 * rapor tanımının TAMAMINI (katalog + ortak filtre motoru) ve REP-705/723'ün
 * önceden HİÇ frontend'i olmayan zamanlama/dashboard uçlarını kapsar.
 *
 * BİLİNÇLİ KAPSAM KARARI — "Arka planda üretilen rapor hazır olduğunda
 * bildirim gelmelidir": bu kod tabanında (FE-812'nin aynı AC için verdiği
 * kararla AYNI) hiçbir arka plan iş kuyruğu/job altyapısı yok (BullMQ yok,
 * job tablosu yok, 6. bir bildirim şablonu yok — bkz. notifications/
 * templateRegistry.ts'in 5 GERÇEK tipi). Tüm JSON/CSV/PDF/XLSX üretimi tek
 * bir HTTP isteği içinde SENKRON çalışır; sahte bir "iş kuyruğu" polling'i
 * icat etmek yerine engelleyici/spinner UX kullanılır (handleExport).
 *
 * BİLİNÇLİ KAPSAM KARARI — Rapor Merkezi'nin tamamı (katalog, filtre,
 * zamanlama, dashboard) /panel altında (yalnızca SUPER_ADMIN/COMPANY_OWNER,
 * bkz. ROLE_GROUPS.PANEL) kurulu — SITE_MANAGER'ın gerçek paneli
 * /santiye-panel'dir ve ORADA ZATEN rep-711'in kendi CSV export butonu var
 * (SiteOperatorPanel.tsx) — bu "S" efor biletinde 27 raporluk tam katalog
 * UI'sini mobil-öncelikli saha paneline de taşımak orantısız olurdu.
 */
export const ReportsPage: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useApp();
  const [activeTab, setActiveTab] = useState<ReportTab>('dashboard');

  // ── Katalog (tüm raporlar için paylaşılan) ──
  const [catalog, setCatalog] = useState<ReportCatalogEntry[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);
  // FE-817: ÖNCEDEN bir katalog-fetch HATASI, boş bir katalog listesiyle
  // (`catalog=[]`, toast 3.5sn'de kaybolur) AYIRT EDİLEMİYORDU — kullanıcı
  // "yetkili olduğunuz rapor yok" metnini görüyordu, bu GERÇEKTEN bir
  // yetki durumu mu yoksa başarısız bir istek mi anlayamıyordu.
  const [catalogError, setCatalogError] = useState<unknown>(null);
  const catalogById = useMemo(() => new Map(catalog.map((r) => [r.id, r])), [catalog]);

  const loadCatalog = useCallback(() => {
    setIsLoadingCatalog(true);
    setCatalogError(null);
    fetchReportCatalog()
      .then(setCatalog)
      .catch((err) => setCatalogError(err))
      .finally(() => setIsLoadingCatalog(false));
  }, []);

  useEffect(() => { loadCatalog(); }, [loadCatalog]);

  const dashboardTab = useDashboardTab();

  const runner = useReportRunner({ catalogById, showToast, catalog });
  const { selectReport } = runner;

  const openDrilldown = (d: DashboardDrilldown) => {
    setActiveTab('catalog');
    selectReport(d.reportId, d.query);
  };

  const scheduleTab = useReportSchedules({ showToast, activeTab });

  const TABS: Array<{ id: ReportTab; label: string; icon: string }> = [
    { id: 'dashboard', label: t('customer.reports.tabs.dashboard'), icon: 'insights' },
    { id: 'catalog', label: t('customer.reports.tabs.catalog'), icon: 'summarize' },
    { id: 'schedules', label: t('customer.reports.tabs.schedules'), icon: 'schedule_send' }
  ];

  return (
    <div className="space-y-6" data-testid="reports-page">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl">
        <div>
          <span className="text-[10px] font-mono text-[#ffdca1] font-bold uppercase tracking-widest">{t('customer.reports.header.eyebrow')}</span>
          <h2 className="text-xl font-extrabold text-[#e5e2e1] uppercase tracking-tight mt-0.5">{t('customer.reports.header.title')}</h2>
          <p className="text-xs text-[#d5c4ab] mt-1">{t('customer.reports.header.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              data-testid={`reports-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition-colors ${
                activeTab === tab.id ? 'bg-[#ffdca1] text-[#412d00]' : 'bg-[#20201f] text-[#d5c4ab] hover:text-[#e5e2e1]'
              }`}
            >
              <span className="material-symbols-outlined text-lg">{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'dashboard' && (
        <DashboardTab {...dashboardTab} openDrilldown={openDrilldown} showToast={showToast} />
      )}

      {activeTab === 'catalog' && (
        <CatalogTab
          {...runner}
          isLoadingCatalog={isLoadingCatalog}
          catalogError={catalogError}
          loadCatalog={loadCatalog}
        />
      )}

      {activeTab === 'schedules' && (
        <SchedulesTab {...scheduleTab} catalog={catalog} catalogById={catalogById} />
      )}
    </div>
  );
};
