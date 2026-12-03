import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext';
import { TenantDetailModal } from '../../components/TenantDetailModal';
import { TenantProvisioningResult } from '../../types';
import { formatLiters, formatDateTime, formatRelative } from '../../utils/format';
import { Field } from '../../components/ui/form';

// FE-805 AC: "son aktivite" — göreli/okunur Türkçe biçim (FE-819: utils/format).
export const TenantsPage: React.FC = () => {
  const { t } = useTranslation();
  const { companies, addCompany, setSelectedTenantForDetail, showToast } = useApp();

  const formatLastActivity = (iso: string | null): string => {
    if (!iso) return t('developer.tenants.neverRefueled');
    return formatRelative(iso);
  };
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
    const text = t('developer.tenants.credentials.clipboardText', {
      username: provisionResult.ownerUsername,
      password: provisionResult.temporaryPassword
    });
    navigator.clipboard?.writeText(text)
      .then(() => showToast(t('developer.tenants.credentials.copySuccess')))
      .catch(() => showToast(t('developer.tenants.credentials.copyError'), 'error'));
  };

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className="bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono text-[#ffb77f] font-bold uppercase tracking-widest">
            {t('developer.tenants.eyebrow')}
          </span>
          <h2 className="text-xl font-extrabold text-[#e5e2e1] uppercase mt-0.5">
            {t('developer.tenants.title')}
          </h2>
          <p className="text-xs text-[#d5c4ab] mt-1">
            {t('developer.tenants.subtitle')}
          </p>
        </div>

        <button
          data-testid="tenant-add-open"
          onClick={() => setIsAddOpen(true)}
          className="bg-[#ffb77f] text-[#412d00] font-black px-4 py-2.5 rounded-xl text-xs flex items-center space-x-2 transition-all cursor-pointer shadow"
        >
          <span className="material-symbols-outlined text-lg">domain_add</span>
          <span>{t('developer.tenants.addButton')}</span>
        </button>
      </div>

      {/* Quick Search */}
      <div className="bg-[#1c1b1b] border border-[#514532]/25 p-4 rounded-xl">
        <div className="relative w-full sm:w-80">
          <input
            type="text"
            data-testid="tenant-search-input"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={t('developer.tenants.searchPlaceholder')}
            className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md pl-9 pr-3 py-2.5 focus:outline-none focus:border-[#ffdca1]"
          />
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#d5c4ab] text-sm">
            search
          </span>
        </div>
      </div>

      {/* Tenants Table */}
      <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-[#353535] text-[#d5c4ab] uppercase text-[10px] tracking-wider font-mono">
              <th className="py-3.5 px-4">{t('developer.tenants.columns.code')}</th>
              <th className="py-3.5 px-4">{t('developer.tenants.columns.name')}</th>
              <th className="py-3.5 px-4">{t('developer.tenants.columns.cityTax')}</th>
              <th className="py-3.5 px-4">{t('developer.tenants.columns.sites')}</th>
              <th className="py-3.5 px-4">{t('developer.tenants.columns.fleetSize')}</th>
              <th className="py-3.5 px-4">{t('developer.tenants.columns.monthlyConsumption')}</th>
              <th className="py-3.5 px-4">{t('developer.tenants.columns.lastActivity')}</th>
              <th className="py-3.5 px-4">{t('developer.tenants.columns.licenseStatus')}</th>
              <th className="py-3.5 px-4 text-right">{t('developer.tenants.columns.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#353535] font-mono">
            {filteredCompanies.map(c => (
              <tr key={c.id} data-testid="tenant-row" data-tenant-name={c.name} data-tenant-id={c.id} className="hover:bg-[#282726] transition-colors">
                <td className="py-3.5 px-4 font-black text-[#ffb77f] text-sm">{c.code}</td>
                <td className="py-3.5 px-4 font-bold text-[#e5e2e1] text-sm">{c.name}</td>
                <td className="py-3.5 px-4 text-[#d5c4ab]">{c.city} / {c.taxNumber}</td>
                <td className="py-3.5 px-4 text-[#e5e2e1]">{t('developer.tenants.siteCount', { count: c.sites.length })}</td>
                <td className="py-3.5 px-4 text-[#ffdca1] font-bold">{t('developer.tenants.vehicleCount', { count: c.activeVehiclesCount })}</td>
                <td className="py-3.5 px-4 text-[#a1e8a2] font-bold">
                  {formatLiters(c.totalFuelThisMonth)}
                </td>
                <td className="py-3.5 px-4 text-[#d5c4ab]" data-testid="tenant-last-activity">
                  {formatLastActivity(c.lastActivityAt)}
                </td>
                <td className="py-3.5 px-4">
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded bg-[#a1e8a2]/10 text-[#a1e8a2] border border-[#a1e8a2]/30">
                    {c.licenseStatus}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-right">
                  <button
                    data-testid="tenant-detail-open"
                    onClick={() => setSelectedTenantForDetail(c)}
                    className="px-3 py-1.5 bg-[#20201f] hover:bg-[#282726] border border-[#353535] text-[#ffb77f] font-bold text-xs rounded-xl cursor-pointer"
                  >
                    {t('developer.tenants.detailAndModules')}
                  </button>
                </td>
              </tr>
            ))}

            {filteredCompanies.length === 0 && (
              <tr>
                <td colSpan={8} className="py-12 text-center text-[#d5c4ab]">
                  {t('developer.tenants.noMatches')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* ADD COMPANY MODAL */}
      {isAddOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 max-w-md w-full space-y-6">
            <div className="flex items-center justify-between border-b border-[#353535] pb-4">
              <h3 className="text-base font-extrabold text-[#e5e2e1] uppercase tracking-wider flex items-center space-x-2">
                <span className="material-symbols-outlined text-[#ffb77f]">domain_add</span>
                <span>{provisionResult ? t('developer.tenants.modal.createdTitle') : t('developer.tenants.modal.createTitle')}</span>
              </h3>
              <button onClick={closeWizard} className="text-[#d5c4ab] hover:text-[#e5e2e1]">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {provisionResult ? (
              // FE-805 AC: "parola tek seferlik gösterilmelidir" — bu ekran,
              // bu sihirbaz kapatıldıktan sonra BİR DAHA gösterilemez
              // (provisionResult yalnızca bu bileşenin local state'inde,
              // kalıcılaştırılmıyor; kaybedilirse parola sıfırlama akışı kullanılır).
              <div className="space-y-4" data-testid="tenant-credentials-panel">
                <div className="p-3 bg-[#ff5f56]/10 border border-[#ff5f56]/30 rounded-xl text-[11px] text-[#ffdca1] font-mono leading-relaxed">
                  {t('developer.tenants.credentials.oneTimeWarning')}
                </div>
                <div className="space-y-2 font-mono text-xs">
                  <div className="bg-[#131313] border border-[#353535] rounded-xl p-3">
                    <span className="text-[10px] text-[#d5c4ab] block mb-0.5">{t('developer.tenants.credentials.usernameLabel')}</span>
                    <span data-testid="tenant-owner-username" className="text-[#e5e2e1] font-bold text-sm">{provisionResult.ownerUsername}</span>
                  </div>
                  <div className="bg-[#131313] border border-[#353535] rounded-xl p-3">
                    <span className="text-[10px] text-[#d5c4ab] block mb-0.5">{t('developer.tenants.credentials.tempPasswordLabel')}</span>
                    <span data-testid="tenant-temp-password" className="text-[#a1e8a2] font-black text-sm select-all">{provisionResult.temporaryPassword}</span>
                  </div>
                  <p className="text-[10px] text-[#d5c4ab] px-1">
                    {t('developer.tenants.credentials.validityNotice', { expiresAt: formatDateTime(provisionResult.passwordExpiresAt) })}
                  </p>
                </div>
                <div className="pt-4 border-t border-[#353535] flex items-center justify-end space-x-3">
                  <button
                    type="button"
                    data-testid="tenant-credentials-copy"
                    onClick={copyCredentials}
                    className="px-4 py-2.5 bg-[#20201f] hover:bg-[#282726] border border-[#353535] text-[#ffb77f] rounded-xl text-xs font-bold flex items-center space-x-1.5"
                  >
                    <span className="material-symbols-outlined text-base">content_copy</span>
                    <span>{t('developer.tenants.credentials.copyButton')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="tenant-credentials-done"
                    onClick={closeWizard}
                    className="px-5 py-2.5 bg-[#ffb77f] text-[#412d00] rounded-xl text-xs font-black"
                  >
                    {t('developer.tenants.credentials.doneButton')}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSave} className="space-y-4">
                <Field label={t('developer.tenants.form.nameLabel')}>
                  <input
                    type="text"
                    data-testid="tenant-name-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('developer.tenants.form.namePlaceholder')}
                    className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-xl p-3 focus:outline-none focus:border-[#ffb77f]"
                    required
                  />
                </Field>

                <Field label={t('developer.tenants.form.cityLabel')}>
                  <input
                    type="text"
                    data-testid="tenant-city-input"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder={t('developer.tenants.form.cityPlaceholder')}
                    className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-xl p-3 focus:outline-none focus:border-[#ffb77f]"
                  />
                </Field>

                <Field label={t('developer.tenants.form.taxNumberLabel')}>
                  <input
                    type="text"
                    data-testid="tenant-tax-input"
                    value={taxNumber}
                    onChange={(e) => setTaxNumber(e.target.value)}
                    placeholder={t('developer.tenants.form.taxNumberPlaceholder')}
                    className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] font-mono text-xs rounded-xl p-3 focus:outline-none focus:border-[#ffb77f]"
                  />
                </Field>

                <div className="pt-4 border-t border-[#353535] flex items-center justify-end space-x-3">
                  <button
                    type="button"
                    onClick={closeWizard}
                    className="px-4 py-2.5 bg-[#20201f] text-[#d5c4ab] rounded-xl text-xs font-bold"
                  >
                    {t('developer.tenants.form.cancel')}
                  </button>
                  <button
                    type="submit"
                    data-testid="tenant-save"
                    className="px-5 py-2.5 bg-[#ffb77f] text-[#412d00] rounded-xl text-xs font-black"
                  >
                    {t('developer.tenants.form.submit')}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* TENANT DETAIL MODAL */}
      <TenantDetailModal />

    </div>
  );
};
