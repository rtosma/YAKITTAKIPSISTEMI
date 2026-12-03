import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3, Clock, FileBarChart } from 'lucide-react';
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

  const TABS: Array<{ id: ReportTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: t('customer.reports.tabs.dashboard'), icon: BarChart3 },
    { id: 'catalog', label: t('customer.reports.tabs.catalog'), icon: FileBarChart },
    { id: 'schedules', label: t('customer.reports.tabs.schedules'), icon: Clock }
  ];

  return (
    <div className="space-y-8" data-testid="reports-page">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono text-primary font-bold uppercase tracking-widest">{t('customer.reports.header.eyebrow')}</span>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase">{t('customer.reports.header.title')}</h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">{t('customer.reports.header.subtitle')}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                data-testid={`reports-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-primary-container text-on-primary-container shadow-lg shadow-primary-container/10'
                    : 'bg-surface-container-low border border-outline-variant/10 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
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
