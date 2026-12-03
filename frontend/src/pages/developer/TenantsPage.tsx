import React, { useState } from 'react';
import { Building2, Search, X, Copy } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { TenantDetailModal } from '../../components/TenantDetailModal';
import { TenantProvisioningResult } from '../../types';
import { formatLiters, formatDateTime, formatRelative } from '../../utils/format';
import { Field } from '../../components/ui/form';

// FE-805 AC: "son aktivite" — göreli/okunur Türkçe biçim (FE-819: utils/format).
function formatLastActivity(iso: string | null): string {
  if (!iso) return 'Hiç ikmal yapılmadı';
  return formatRelative(iso);
}

export const TenantsPage: React.FC = () => {
  const { companies, addCompany, setSelectedTenantForDetail, showToast } = useApp();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [taxNumber, setTaxNumber] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  // FE-805 AC: "parola tek seferlik gösterilmelidir" + Teknik Not: "sayfadan
  // ayrılınca bir daha gösterilmemelidir." — yalnızca oluşturma anındaki bu
  // state'te tutulur, hiçbir yerde kalıcılaştırılmaz (localStorage/context yok).
  const [provisionResult, setProvisionResult] = useState<TenantProvisioningResult | null>(null);

  const filteredCompanies = companies.filter(c =>
    !searchTerm.trim() ||
    c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.city.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const result = await addCompany({
      name: name.trim(),
      city: city || 'İstanbul',
      taxNumber: taxNumber || '1234567890'
    });

    setName('');
    setCity('');
    setTaxNumber('');
    if (result) {
      // Formdan tek seferlik parola ekranına geç — sihirbaz henüz kapanmıyor.
      setProvisionResult(result);
    } else {
      setIsAddOpen(false);
    }
  };

  const closeWizard = () => {
    setIsAddOpen(false);
    setProvisionResult(null);
  };

  const copyCredentials = () => {
    if (!provisionResult) return;
    const text = `Kullanıcı adı: ${provisionResult.ownerUsername}\nGeçici parola: ${provisionResult.temporaryPassword}`;
    navigator.clipboard?.writeText(text)
      .then(() => showToast('Kimlik bilgileri panoya kopyalandı.'))
      .catch(() => showToast('Kopyalama başarısız — elle kopyalayın.', 'error'));
  };

  return (
    <div className="space-y-8">

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono text-secondary font-black uppercase tracking-[0.2em]">
            KİRACI FİRMA YÖNETİMİ
          </span>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase mt-0.5">
            Tüm B2B SaaS Müşteri Firmaları
          </h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">
              Platformda kayıtlı tüm firmaların şantiye, araç sayıları ve lisanslı modül durumları
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="tenant-add-open"
          onClick={() => setIsAddOpen(true)}
          className="bg-primary-container text-on-primary-container hover:bg-primary font-black px-5 py-3 rounded-lg text-xs uppercase tracking-widest flex items-center gap-2 transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer shrink-0"
        >
          <Building2 className="w-4 h-4" />
          <span>Yeni Firma Ekle</span>
        </button>
      </div>

      {/* Quick Search */}
      <div className="bg-surface-container-low border border-outline-variant/10 p-4 rounded-xl">
        <div className="relative w-full sm:w-80">
          <input
            type="text"
            data-testid="tenant-search-input"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Firma adı, kodu veya şehir ara..."
            className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg pl-9 pr-3 py-2.5 focus:outline-none focus:border-primary placeholder:text-on-surface-variant/50"
          />
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
        </div>
      </div>

      {/* Tenants Table */}
      <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface-container-lowest/60 border-b border-outline-variant/10 text-[10px] font-black uppercase tracking-widest text-on-surface-variant font-mono">
                <th className="py-3.5 px-4">Firma Kodu</th>
                <th className="py-3.5 px-4">Firma Ünvanı</th>
                <th className="py-3.5 px-4">Şehir / Vergi No</th>
                <th className="py-3.5 px-4">Şantiye</th>
                <th className="py-3.5 px-4">Filo Büyüklüğü</th>
                <th className="py-3.5 px-4">Aylık Tüketim</th>
                <th className="py-3.5 px-4">Son Aktivite</th>
                <th className="py-3.5 px-4">Lisans Durumu</th>
                <th className="py-3.5 px-4 text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10 font-mono">
              {filteredCompanies.map(c => (
                <tr key={c.id} data-testid="tenant-row" data-tenant-name={c.name} data-tenant-id={c.id} className="hover:bg-surface-container/50 transition-colors">
                  <td className="py-3.5 px-4 font-black text-secondary text-sm">{c.code}</td>
                  <td className="py-3.5 px-4 font-bold text-on-surface text-sm">{c.name}</td>
                  <td className="py-3.5 px-4 text-on-surface-variant">{c.city} / {c.taxNumber}</td>
                  <td className="py-3.5 px-4 text-on-surface">{c.sites.length} Şantiye</td>
                  <td className="py-3.5 px-4 text-primary font-bold">{c.activeVehiclesCount} Araç</td>
                  <td className="py-3.5 px-4 text-emerald-700 font-bold">
                    {formatLiters(c.totalFuelThisMonth)}
                  </td>
                  <td className="py-3.5 px-4 text-on-surface-variant" data-testid="tenant-last-activity">
                    {formatLastActivity(c.lastActivityAt)}
                  </td>
                  <td className="py-3.5 px-4">
                    <span className="text-[10px] font-bold px-2.5 py-1 rounded bg-green-500/10 text-emerald-700 border border-green-500/20">
                      {c.licenseStatus}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      data-testid="tenant-detail-open"
                      onClick={() => setSelectedTenantForDetail(c)}
                      className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-primary font-bold text-xs rounded-lg transition-colors cursor-pointer"
                    >
                      Detay & Modüller
                    </button>
                  </td>
                </tr>
              ))}

              {filteredCompanies.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-on-surface-variant">
                    Aramayla eşleşen firma bulunamadı.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ADD COMPANY MODAL */}
      {isAddOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-low border border-outline-variant/20 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-6 border-b border-outline-variant/10 bg-surface-container">
              <h3 className="text-base font-black text-primary uppercase tracking-wider flex items-center gap-2">
                <Building2 className="w-5 h-5 text-primary" />
                <span>{provisionResult ? 'Firma Oluşturuldu' : 'Yeni Kiracı Firma Kaydı'}</span>
              </h3>
              <button
                type="button"
                onClick={closeWizard}
                aria-label="Kapat"
                className="p-2 hover:bg-surface-bright rounded-full transition-colors text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              {provisionResult ? (
                // FE-805 AC: "parola tek seferlik gösterilmelidir" — bu ekran,
                // bu sihirbaz kapatıldıktan sonra BİR DAHA gösterilemez
                // (provisionResult yalnızca bu bileşenin local state'inde,
                // kalıcılaştırılmıyor; kaybedilirse parola sıfırlama akışı kullanılır).
                <div className="space-y-4" data-testid="tenant-credentials-panel">
                  <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-[11px] text-primary font-mono leading-relaxed">
                    ⚠️ Bu parola yalnızca ŞİMDİ gösterilir, bir daha görüntülenemez. Kapatmadan önce kaydedin veya kopyalayın.
                  </div>
                  <div className="space-y-2 font-mono text-xs">
                    <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-xl p-3">
                      <span className="text-[10px] text-on-surface-variant block mb-0.5 uppercase tracking-wider">Kullanıcı Adı</span>
                      <span data-testid="tenant-owner-username" className="text-on-surface font-bold text-sm">{provisionResult.ownerUsername}</span>
                    </div>
                    <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-xl p-3">
                      <span className="text-[10px] text-on-surface-variant block mb-0.5 uppercase tracking-wider">Geçici Parola</span>
                      <span data-testid="tenant-temp-password" className="text-emerald-700 font-black text-sm select-all">{provisionResult.temporaryPassword}</span>
                    </div>
                    <p className="text-[10px] text-on-surface-variant px-1">
                      Geçerlilik: {formatDateTime(provisionResult.passwordExpiresAt)}'e kadar — ilk girişte değiştirilmesi zorunludur.
                    </p>
                  </div>
                  <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      data-testid="tenant-credentials-copy"
                      onClick={copyCredentials}
                      className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-primary rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Copy className="w-4 h-4" />
                      <span>Kopyala</span>
                    </button>
                    <button
                      type="button"
                      data-testid="tenant-credentials-done"
                      onClick={closeWizard}
                      className="px-5 py-2.5 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-wider transition-all cursor-pointer"
                    >
                      Kaydettim, Kapat
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSave} className="space-y-4">
                  <Field label="Firma Ünvanı">
                    <input
                      type="text"
                      data-testid="tenant-name-input"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="örn. Yılmaz İnşaat A.Ş."
                      className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-3 focus:outline-none focus:border-primary placeholder:text-on-surface-variant/40"
                      required
                    />
                  </Field>

                  <Field label="Şehir">
                    <input
                      type="text"
                      data-testid="tenant-city-input"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="örn. Ankara"
                      className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-3 focus:outline-none focus:border-primary placeholder:text-on-surface-variant/40"
                    />
                  </Field>

                  <Field label="Vergi Numarası">
                    <input
                      type="text"
                      data-testid="tenant-tax-input"
                      value={taxNumber}
                      onChange={(e) => setTaxNumber(e.target.value)}
                      placeholder="10 haneli VKN"
                      className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface font-mono text-xs rounded-lg p-3 focus:outline-none focus:border-primary placeholder:text-on-surface-variant/40"
                    />
                  </Field>

                  <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={closeWizard}
                      className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold transition-colors cursor-pointer"
                    >
                      İptal
                    </button>
                    <button
                      type="submit"
                      data-testid="tenant-save"
                      className="px-5 py-2.5 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-wider transition-all cursor-pointer"
                    >
                      Firmayı Kaydet
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TENANT DETAIL MODAL */}
      <TenantDetailModal />

    </div>
  );
};
