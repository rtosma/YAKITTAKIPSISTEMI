import React, { useState } from 'react';
import {
  AlertTriangle,
  Blocks,
  Brain,
  Building2,
  CheckCircle2,
  Receipt,
  ShieldCheck,
  Star,
  Warehouse,
  Wrench,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePermissions } from '../hooks/usePermissions';
import { CompanyModule } from '../types';
import { formatLiters } from '../utils/format';

export const TenantDetailModal: React.FC = () => {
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

  const moduleDefinitions: { key: keyof CompanyModule; title: string; desc: string; icon: React.ComponentType<{ className?: string }> }[] = [
    {
      key: 'eInvoice',
      title: 'e-İrsaliye Entegrasyonu',
      desc: 'GİB UBL-TR e-İrsaliye otomatik bildirimi ve e-Fatura eşleme',
      icon: Receipt
    },
    {
      key: 'aiAnomaly',
      title: 'AI Hırsızlık & Anomali Motoru',
      desc: 'Debimetre vs ultrasonik seviye kaçak & hortum müdahale tespiti',
      icon: Brain
    },
    {
      key: 'smartWarehouse',
      title: 'Akıllı Ambar & Depo',
      desc: 'Maden & şantiye ana stok, yedek parça ve malzeme takibi',
      icon: Warehouse
    },
    {
      key: 'maintenanceTrack',
      title: 'Bakım & Arıza Takibi',
      desc: 'Çalışma saati / km bazlı periyodik servis ve filtre uyarıları',
      icon: Wrench
    },
    {
      key: 'driverScore',
      title: 'Şoför Performans Skoru',
      desc: 'Rolanti süresi, aşırı tüketim ve güvenli ikmal skorlaması',
      icon: Star
    },
    {
      key: 'crossSiteAuth',
      title: 'Çapraz Şantiye İkmal Yetkisi',
      desc: 'Konsorsiyum & partner şantiyelerden ortak akaryakıt alabilme',
      icon: ShieldCheck
    }
  ];

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm flex justify-end animate-fadeIn">
      <div
        className="fixed inset-0"
        onClick={() => setSelectedTenantForDetail(null)}
      />

      <div className="relative bg-surface-container-low border-l border-outline-variant/20 w-full max-w-xl p-6 sm:p-8 space-y-6 overflow-y-auto custom-scrollbar shadow-2xl z-10 flex flex-col justify-between">

        <div className="space-y-6">

          {/* Header */}
          <div className="flex items-start justify-between pb-4 border-b border-outline-variant/10">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-black text-secondary bg-secondary/10 border border-secondary/30 px-2.5 py-0.5 rounded">
                  {tenant.code}
                </span>
                <span className="text-[10px] font-mono text-on-surface-variant">{tenant.city} / VKN: {tenant.taxNumber}</span>
              </div>
              <h2 className="text-xl font-black text-primary uppercase tracking-tight">
                {tenant.name}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setSelectedTenantForDetail(null)}
              aria-label="Kapat"
              className="p-2 text-on-surface-variant hover:text-on-surface hover:bg-surface-bright rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* License Status Management */}
          <div className="bg-surface-container-lowest border border-outline-variant/20 p-4 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold text-secondary uppercase tracking-wider">
                Lisans & Abonelik Durumu
              </span>
              <span className="text-[10px] font-mono text-on-surface-variant">
                Bitiş: <strong className="text-on-surface">{tenant.licenseExpiry}</strong>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              {(['AKTİF', 'ASKIDA', 'DENEME'] as const).map(status => {
                const isActive = tenant.licenseStatus === status;
                let colorClass = 'border-outline-variant/20 text-on-surface-variant bg-surface-container-low hover:bg-surface-container-high';
                if (isActive) {
                  if (status === 'AKTİF') colorClass = 'border-green-500/40 bg-green-500/15 text-emerald-700 font-black';
                  if (status === 'ASKIDA') colorClass = 'border-red-500/40 bg-red-500/15 text-red-600 font-black';
                  if (status === 'DENEME') colorClass = 'border-primary/40 bg-primary/15 text-primary font-black';
                }
                // FE-803: yetkisizse buton yok — yalnızca aktif durum salt-okunur gösterilir.
                if (!canManageLicense) {
                  if (!isActive) return null;
                  return (
                    <span
                      key={status}
                      className={`py-2 px-3 rounded-lg border text-xs font-mono text-center col-span-3 ${colorClass}`}
                    >
                      {status}
                    </span>
                  );
                }
                return (
                  <button
                    key={status}
                    data-testid={`license-status-${status}`}
                    onClick={() => status === 'ASKIDA' ? setPendingAction({ type: 'SUSPEND' }) : updateCompanyStatus(tenant.id, status)}
                    className={`py-2 px-3 rounded-lg border text-xs font-mono text-center transition-all cursor-pointer ${colorClass}`}
                  >
                    {status}
                  </button>
                );
              })}
            </div>
          </div>

          {/* B2B SaaS Modules Management */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em] flex items-center gap-2">
                <Blocks className="w-4 h-4 text-secondary" />
                <span>Modül Yetkileri & Lisans İzinleri</span>
              </h3>
              <span className="text-[10px] font-mono text-on-surface-variant">Anlık Aktif/Pasif Değişimi</span>
            </div>

            <div className="space-y-2.5">
              {moduleDefinitions.map((mod) => {
                const isEnabled = !!tenant.modules[mod.key];
                const ModIcon = mod.icon;
                return (
                  <div
                    key={mod.key}
                    className="bg-surface-container-lowest border border-outline-variant/10 p-3.5 rounded-xl flex items-center justify-between gap-3 hover:border-secondary/40 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className={`p-2 rounded-lg shrink-0 ${
                        isEnabled ? 'bg-secondary/15 text-secondary' : 'bg-surface-container-low text-on-surface-variant/50'
                      }`}>
                        <ModIcon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-bold text-xs text-on-surface truncate">{mod.title}</h4>
                        <p className="text-[11px] text-on-surface-variant line-clamp-1">{mod.desc}</p>
                      </div>
                    </div>

                    {canManageModules ? (
                      <button
                        data-testid={`module-toggle-${mod.key}`}
                        data-enabled={isEnabled ? 'true' : 'false'}
                        onClick={() => isEnabled
                          ? setPendingAction({ type: 'DISABLE_MODULE', moduleKey: mod.key, title: mod.title })
                          : toggleCompanyModule(tenant.id, mod.key)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer shrink-0 ${
                          isEnabled
                            ? 'bg-green-500/15 border border-green-500/30 text-emerald-700 hover:bg-green-500/25'
                            : 'bg-surface-container-low text-on-surface-variant border border-outline-variant/20 hover:border-secondary/50'
                        }`}
                      >
                        {isEnabled ? 'AÇIK' : 'KAPALI'}
                      </button>
                    ) : (
                      // FE-803: yetkisizse tıklanabilir buton yerine salt-okunur rozet.
                      <span
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold shrink-0 select-none ${
                          isEnabled ? 'bg-green-500/15 border border-green-500/30 text-emerald-700' : 'bg-surface-container-low text-on-surface-variant border border-outline-variant/20'
                        }`}
                      >
                        {isEnabled ? 'AÇIK' : 'KAPALI'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Registered Sites List */}
          <div className="space-y-3 pt-2">
            <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-secondary" />
              <span>Kayıtlı Şantiyeler ({tenant.sites.length})</span>
            </h3>

            <div className="space-y-2">
              {tenant.sites.map((site) => (
                <div key={site.id} className="bg-surface-container-lowest border border-outline-variant/10 p-3 rounded-xl flex items-center justify-between font-mono text-xs">
                  <div>
                    <p className="font-bold text-on-surface">{site.name}</p>
                    <p className="text-[10px] text-on-surface-variant">{site.location}</p>
                  </div>
                  <div className="text-right text-[10px]">
                    <span className="text-primary font-bold block">{site.activeVehiclesCount} Araç</span>
                    <span className="text-emerald-700 font-bold block">{site.activeTanksCount} Tank</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Key Metrics Summary */}
          <div className="grid grid-cols-2 gap-3 pt-2 font-mono text-xs">
            <div className="bg-surface-container-lowest border border-outline-variant/10 border-l-4 border-l-primary p-3.5 rounded-lg space-y-1">
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-on-surface-variant block">Filo Büyüklüğü</span>
              <span className="text-lg font-black text-primary">{tenant.activeVehiclesCount} Kayıtlı Araç</span>
            </div>
            <div className="bg-surface-container-lowest border border-outline-variant/10 border-l-4 border-l-green-500 p-3.5 rounded-lg space-y-1">
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-on-surface-variant block">Aylık İkmal Hacmi</span>
              <span className="text-lg font-black text-emerald-700">
                {formatLiters(tenant.totalFuelThisMonth)}
              </span>
            </div>
          </div>

        </div>

        {/* Modal Footer */}
        <div className="pt-4 border-t border-outline-variant/10">
          <button
            onClick={() => setSelectedTenantForDetail(null)}
            className="w-full py-3 bg-primary-container hover:bg-primary text-on-primary-container font-black text-xs rounded-lg transition-all active:scale-95 cursor-pointer uppercase tracking-widest shadow-lg shadow-primary-container/10"
          >
            Detay Panelini Kapat
          </button>
        </div>

      </div>

      {/* Yıkıcı işlem onay diyaloğu (dondurma / modül kapatma) */}
      {pendingAction && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[110] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-low border border-red-500/30 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center gap-3 text-red-600">
              <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-sm text-on-surface uppercase font-mono tracking-wide">
                  {pendingAction.type === 'SUSPEND' ? 'FİRMAYI DONDURMA UYARISI' : 'MODÜL KAPATMA UYARISI'}
                </h3>
                <span className="text-[10px] text-primary font-mono">{tenant.name}</span>
              </div>
            </div>

            <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-xl p-4 text-xs text-on-surface-variant font-mono leading-relaxed">
              {pendingAction.type === 'SUSPEND' ? (
                <p>Bu firma <strong className="text-red-600">ASKIDA</strong> durumuna alınacak. Firmanın TÜM kullanıcıları (COMPANY_OWNER, SITE_MANAGER, operatörler) oturum açamayacak ve API erişimi kesilecektir.</p>
              ) : (
                <p><strong className="text-red-600">{pendingAction.title}</strong> modülü kapatılacak. Bu modüle bağlı ekranlar/menüler firmanın tüm kullanıcılarından ANINDA kaybolacak ve modülün ürettiği veriler artık görüntülenemeyecek.</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface font-mono text-xs rounded-lg transition-colors cursor-pointer font-bold"
              >
                İptal / Vazgeç
              </button>
              <button
                type="button"
                data-testid="destructive-action-confirm"
                onClick={() => {
                  if (pendingAction.type === 'SUSPEND') updateCompanyStatus(tenant.id, 'ASKIDA');
                  else toggleCompanyModule(tenant.id, pendingAction.moduleKey);
                  setPendingAction(null);
                }}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white font-black rounded-lg text-xs uppercase tracking-wider transition-all cursor-pointer shadow-lg flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{pendingAction.type === 'SUSPEND' ? 'Evet, Dondur' : 'Evet, Kapat'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
