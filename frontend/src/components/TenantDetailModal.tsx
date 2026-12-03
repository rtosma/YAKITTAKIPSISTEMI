import React, { useState } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { usePermissions } from '../hooks/usePermissions';
import { CompanyModule } from '../types';
import { formatLiters } from '../utils/format';

export const TenantDetailModal: React.FC = () => {
  const { t } = useTranslation();
  const { selectedTenantForDetail, setSelectedTenantForDetail, toggleCompanyModule, updateCompanyStatus } = useApp();
  // FE-805 AC: "Tenant dondurma işlemi onay gerektirmelidir." + Teknik Not:
  // "Modül kapatma yıkıcı bir işlemdir; onay diyaloğu ... gösterilmelidir."
  // Tek bir "bekleyen onay" durumu — ya bir lisans durumu ya da bir modül
  // kapatma isteği (aynı anda yalnızca biri açık olabilir).
  const [pendingAction, setPendingAction] = useState<
    | { type: 'SUSPEND' }
    | { type: 'DISABLE_MODULE'; moduleKey: keyof CompanyModule; title: string }
    | null
  >(null);
  // FE-803: "Modül Aç/Kapa" ve lisans durumu değişimi yalnızca SUPER_ADMIN'e
  // açıktır (backend PATCH /companies/:id). Bu modal zaten yalnızca /admin
  // altında render ediliyor (route guard'lı) — buradaki kontrol defense-in-depth
  // ve yetkisiz durumda butonlar DOM'a hiç basılmaz, salt-okunur rozet gösterilir.
  const { can } = usePermissions();
  const canManageModules = can('TOGGLE_COMPANY_MODULE');
  const canManageLicense = can('SET_COMPANY_LICENSE');

  if (!selectedTenantForDetail) return null;

  const tenant = selectedTenantForDetail;

  const moduleDefinitions: { key: keyof CompanyModule; title: string; desc: string; icon: string }[] = [
    {
      key: 'eInvoice',
      title: t('components.tenantDetail.modules.eInvoice.title'),
      desc: t('components.tenantDetail.modules.eInvoice.desc'),
      icon: 'receipt'
    },
    {
      key: 'aiAnomaly',
      title: t('components.tenantDetail.modules.aiAnomaly.title'),
      desc: t('components.tenantDetail.modules.aiAnomaly.desc'),
      icon: 'psychology'
    },
    {
      key: 'smartWarehouse',
      title: t('components.tenantDetail.modules.smartWarehouse.title'),
      desc: t('components.tenantDetail.modules.smartWarehouse.desc'),
      icon: 'warehouse'
    },
    {
      key: 'maintenanceTrack',
      title: t('components.tenantDetail.modules.maintenanceTrack.title'),
      desc: t('components.tenantDetail.modules.maintenanceTrack.desc'),
      icon: 'build'
    },
    {
      key: 'driverScore',
      title: t('components.tenantDetail.modules.driverScore.title'),
      desc: t('components.tenantDetail.modules.driverScore.desc'),
      icon: 'stars'
    },
    {
      key: 'crossSiteAuth',
      title: t('components.tenantDetail.modules.crossSiteAuth.title'),
      desc: t('components.tenantDetail.modules.crossSiteAuth.desc'),
      icon: 'verified'
    }
  ];

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex justify-end animate-fadeIn">
      <div 
        className="fixed inset-0"
        onClick={() => setSelectedTenantForDetail(null)}
      />

      <div className="relative bg-[#1c1b1b] border-l border-[#353535] w-full max-w-xl p-6 sm:p-8 space-y-6 overflow-y-auto shadow-2xl z-10 flex flex-col justify-between">
        
        <div className="space-y-6">
          
          {/* Header */}
          <div className="flex items-start justify-between pb-4 border-b border-[#353535]">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <span className="font-mono text-xs font-black text-[#ffb77f] bg-[#ffb77f]/10 border border-[#ffb77f]/30 px-2.5 py-0.5 rounded">
                  {tenant.code}
                </span>
                <span className="text-[10px] font-mono text-[#d5c4ab]">
                  {t('components.tenantDetail.cityAndTaxNumber', { city: tenant.city, taxNumber: tenant.taxNumber })}
                </span>
              </div>
              <h2 className="text-xl font-black text-[#e5e2e1] uppercase tracking-wide">
                {tenant.name}
              </h2>
            </div>
            
            <button
              onClick={() => setSelectedTenantForDetail(null)}
              className="p-2 text-[#d5c4ab] hover:text-[#e5e2e1] hover:bg-[#282726] rounded-xl transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-2xl">close</span>
            </button>
          </div>

          {/* License Status Management */}
          <div className="bg-[#20201f] border border-[#353535] p-4.5 rounded-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold text-[#ffb77f] uppercase tracking-wider">
                {t('components.tenantDetail.licenseStatusTitle')}
              </span>
              <span className="text-[10px] font-mono text-[#d5c4ab]">
                {t('components.tenantDetail.licenseExpiryLabel')} <strong className="text-[#e5e2e1]">{tenant.licenseExpiry}</strong>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              {(['AKTİF', 'ASKIDA', 'DENEME'] as const).map(status => {
                const isActive = tenant.licenseStatus === status;
                let colorClass = 'border-[#353535] text-[#d5c4ab] bg-[#131313]';
                if (isActive) {
                  if (status === 'AKTİF') colorClass = 'border-[#a1e8a2] bg-[#a1e8a2]/20 text-[#a1e8a2] font-black';
                  if (status === 'ASKIDA') colorClass = 'border-[#ff5f56] bg-[#ff5f56]/20 text-[#ff5f56] font-black';
                  if (status === 'DENEME') colorClass = 'border-[#ffdca1] bg-[#ffdca1]/20 text-[#ffdca1] font-black';
                }
                const statusLabel = t(`components.tenantDetail.licenseStatuses.${status}`);
                // FE-803: yetkisizse buton yok — yalnızca aktif durum salt-okunur gösterilir.
                if (!canManageLicense) {
                  if (!isActive) return null;
                  return (
                    <span
                      key={status}
                      className={`py-2 px-3 rounded-xl border text-xs font-mono text-center col-span-3 ${colorClass}`}
                    >
                      {statusLabel}
                    </span>
                  );
                }
                return (
                  <button
                    key={status}
                    data-testid={`license-status-${status}`}
                    onClick={() => status === 'ASKIDA' ? setPendingAction({ type: 'SUSPEND' }) : updateCompanyStatus(tenant.id, status)}
                    className={`py-2 px-3 rounded-xl border text-xs font-mono text-center transition-all cursor-pointer ${colorClass}`}
                  >
                    {statusLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* B2B SaaS Modules Management */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-[#e5e2e1] uppercase tracking-wider flex items-center space-x-2">
                <span className="material-symbols-outlined text-[#ffb77f] text-base">extension</span>
                <span>{t('components.tenantDetail.modulePermissionsTitle')}</span>
              </h3>
              <span className="text-[10px] font-mono text-[#d5c4ab]">{t('components.tenantDetail.instantToggleNote')}</span>
            </div>

            <div className="space-y-2.5">
              {moduleDefinitions.map((mod) => {
                const isEnabled = !!tenant.modules[mod.key];
                return (
                  <div
                    key={mod.key}
                    className="bg-[#20201f] border border-[#353535] p-3.5 rounded-2xl flex items-center justify-between gap-3 hover:border-[#ffb77f]/40 transition-colors"
                  >
                    <div className="flex items-start space-x-3 min-w-0">
                      <div className={`p-2 rounded-xl shrink-0 ${
                        isEnabled ? 'bg-[#ffb77f]/15 text-[#ffb77f]' : 'bg-[#131313] text-[#d5c4ab]/50'
                      }`}>
                        <span className="material-symbols-outlined text-xl">{mod.icon}</span>
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-bold text-xs text-[#e5e2e1] truncate">{mod.title}</h4>
                        <p className="text-[11px] text-[#d5c4ab] line-clamp-1">{mod.desc}</p>
                      </div>
                    </div>

                    {canManageModules ? (
                      <button
                        data-testid={`module-toggle-${mod.key}`}
                        data-enabled={isEnabled ? 'true' : 'false'}
                        onClick={() => isEnabled
                          ? setPendingAction({ type: 'DISABLE_MODULE', moduleKey: mod.key, title: mod.title })
                          : toggleCompanyModule(tenant.id, mod.key)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer shrink-0 ${
                          isEnabled
                            ? 'bg-[#a1e8a2] text-[#412d00] shadow-sm'
                            : 'bg-[#131313] text-[#d5c4ab] border border-[#353535] hover:border-[#ffb77f]/50'
                        }`}
                      >
                        {isEnabled ? t('components.tenantDetail.moduleOn') : t('components.tenantDetail.moduleOff')}
                      </button>
                    ) : (
                      // FE-803: yetkisizse tıklanabilir buton yerine salt-okunur rozet.
                      <span
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-mono font-bold shrink-0 select-none ${
                          isEnabled ? 'bg-[#a1e8a2]/20 text-[#a1e8a2]' : 'bg-[#131313] text-[#d5c4ab] border border-[#353535]'
                        }`}
                      >
                        {isEnabled ? t('components.tenantDetail.moduleOn') : t('components.tenantDetail.moduleOff')}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Registered Sites List */}
          <div className="space-y-3 pt-2">
            <h3 className="text-xs font-extrabold text-[#e5e2e1] uppercase tracking-wider flex items-center space-x-2">
              <span className="material-symbols-outlined text-[#ffb77f] text-base">location_city</span>
              <span>{t('components.tenantDetail.registeredSitesTitle', { count: tenant.sites.length })}</span>
            </h3>

            <div className="space-y-2">
              {tenant.sites.map((site) => (
                <div key={site.id} className="bg-[#20201f] border border-[#353535] p-3 rounded-xl flex items-center justify-between font-mono text-xs">
                  <div>
                    <p className="font-bold text-[#e5e2e1]">{site.name}</p>
                    <p className="text-[10px] text-[#d5c4ab]">{site.location}</p>
                  </div>
                  <div className="text-right text-[10px]">
                    <span className="text-[#ffdca1] font-bold block">{t('components.tenantDetail.siteVehiclesCount', { count: site.activeVehiclesCount })}</span>
                    <span className="text-[#a1e8a2] font-bold block">{t('components.tenantDetail.siteTanksCount', { count: site.activeTanksCount })}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Key Metrics Summary */}
          <div className="grid grid-cols-2 gap-3 pt-2 font-mono text-xs">
            <div className="bg-[#20201f] border border-[#353535] p-3.5 rounded-xl space-y-1">
              <span className="text-[10px] text-[#d5c4ab] font-bold uppercase block">{t('components.tenantDetail.fleetSizeLabel')}</span>
              <span className="text-lg font-black text-[#ffdca1]">{t('components.tenantDetail.registeredVehiclesCount', { count: tenant.activeVehiclesCount })}</span>
            </div>
            <div className="bg-[#20201f] border border-[#353535] p-3.5 rounded-xl space-y-1">
              <span className="text-[10px] text-[#d5c4ab] font-bold uppercase block">{t('components.tenantDetail.monthlyFuelVolumeLabel')}</span>
              <span className="text-lg font-black text-[#a1e8a2]">
                {formatLiters(tenant.totalFuelThisMonth)}
              </span>
            </div>
          </div>

        </div>

        {/* Modal Footer */}
        <div className="pt-4 border-t border-[#353535]">
          <button
            onClick={() => setSelectedTenantForDetail(null)}
            className="w-full py-2.5 bg-[#ffb77f] hover:bg-[#ffdca1] text-[#412d00] font-black text-xs rounded-xl transition-all cursor-pointer uppercase shadow"
          >
            {t('components.tenantDetail.closePanel')}
          </button>
        </div>

      </div>

      {/* Yıkıcı işlem onay diyaloğu (dondurma / modül kapatma) */}
      {pendingAction && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#1c1b1b] border border-[#ff5f56]/50 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center space-x-3 text-[#ff5f56]">
              <div className="w-10 h-10 rounded-xl bg-[#ff5f56]/10 border border-[#ff5f56]/30 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-2xl">warning</span>
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-[#e5e2e1] uppercase font-mono tracking-wide">
                  {pendingAction.type === 'SUSPEND'
                    ? t('components.tenantDetail.suspendWarningTitle')
                    : t('components.tenantDetail.disableModuleWarningTitle')}
                </h3>
                <span className="text-[10px] text-[#ffdca1] font-mono">{tenant.name}</span>
              </div>
            </div>

            <div className="bg-[#141313] border border-[#353535] rounded-xl p-4 text-xs text-[#d5c4ab] font-mono leading-relaxed">
              {pendingAction.type === 'SUSPEND' ? (
                <p>
                  <Trans
                    i18nKey="components.tenantDetail.suspendWarningBody"
                    components={{ status: <strong className="text-[#ff5f56]" /> }}
                  />
                </p>
              ) : (
                <p>
                  <Trans
                    i18nKey="components.tenantDetail.disableModuleWarningBody"
                    values={{ title: pendingAction.title }}
                    components={{ title: <strong className="text-[#ff5f56]" /> }}
                  />
                </p>
              )}
            </div>

            <div className="flex items-center justify-end space-x-3 pt-1">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-4 py-2.5 bg-[#20201f] hover:bg-[#353535] border border-[#514532]/40 text-[#e5e2e1] font-mono text-xs rounded-xl transition-colors cursor-pointer font-bold"
              >
                {t('components.tenantDetail.cancelAction')}
              </button>
              <button
                type="button"
                data-testid="destructive-action-confirm"
                onClick={() => {
                  if (pendingAction.type === 'SUSPEND') updateCompanyStatus(tenant.id, 'ASKIDA');
                  else toggleCompanyModule(tenant.id, pendingAction.moduleKey);
                  setPendingAction(null);
                }}
                className="px-5 py-2.5 bg-gradient-to-r from-[#ff5f56] to-[#c73a32] hover:from-[#ff8a83] hover:to-[#ff5f56] text-[#2b0705] font-black rounded-xl text-xs uppercase tracking-wider transition-all cursor-pointer shadow-lg flex items-center space-x-1.5"
              >
                <span className="material-symbols-outlined text-base">check_circle</span>
                <span>
                  {pendingAction.type === 'SUSPEND'
                    ? t('components.tenantDetail.confirmSuspend')
                    : t('components.tenantDetail.confirmDisableModule')}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
