import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Search, X, Copy } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { TenantDetailModal } from '../../components/modals/TenantDetailModal';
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
    <div className="space-y-4">

      {/* Header */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-on-surface tracking-tight">
            {t('developer.tenants.title')}
          </h1>
          <p className="text-xs text-on-surface-variant mt-0.5">
            {t('developer.tenants.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <input
              type="text"
              data-testid="tenant-search-input"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('developer.tenants.searchPlaceholder')}
              className="w-52 sm:w-64 bg-white border border-slate-200 text-on-surface text-xs rounded-lg pl-8 pr-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary placeholder:text-on-surface-variant/60"
            />
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none" />
          </div>

          <button
            type="button"
            data-testid="tenant-add-open"
            onClick={() => setIsAddOpen(true)}
            className="bg-primary text-on-primary-container hover:bg-primary-container font-medium px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer shrink-0"
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>{t('developer.tenants.addButton')}</span>
          </button>
        </div>
      </div>

      {/* Tenants Table */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-xs font-medium text-on-surface-variant">
                <th className="py-2.5 px-4 font-medium">{t('developer.tenants.columns.code')}</th>
                <th className="py-2.5 px-4 font-medium">{t('developer.tenants.columns.name')}</th>
                <th className="py-2.5 px-4 font-medium">{t('developer.tenants.columns.cityTax')}</th>
                <th className="py-2.5 px-4 font-medium">{t('developer.tenants.columns.sites')}</th>
                <th className="py-2.5 px-4 font-medium">{t('developer.tenants.columns.fleetSize')}</th>
                <th className="py-2.5 px-4 font-medium">{t('developer.tenants.columns.monthlyConsumption')}</th>
                <th className="py-2.5 px-4 font-medium">{t('developer.tenants.columns.lastActivity')}</th>
                <th className="py-2.5 px-4 font-medium">{t('developer.tenants.columns.licenseStatus')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('developer.tenants.columns.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCompanies.map(c => (
                <tr key={c.id} data-testid="tenant-row" data-tenant-name={c.name} data-tenant-id={c.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-4 font-mono font-semibold text-primary whitespace-nowrap">{c.code}</td>
                  <td className="py-3 px-4 font-semibold text-on-surface">{c.name}</td>
                  <td className="py-3 px-4 text-on-surface-variant">{c.city} / <span className="font-mono tabular-nums">{c.taxNumber}</span></td>
                  <td className="py-3 px-4 text-on-surface">{t('developer.tenants.siteCount', { count: c.sites.length })}</td>
                  <td className="py-3 px-4 text-on-surface font-medium">{t('developer.tenants.vehicleCount', { count: c.activeVehiclesCount })}</td>
                  <td className="py-3 px-4 font-mono text-emerald-700 font-semibold tabular-nums">
                    {formatLiters(c.totalFuelThisMonth)}
                  </td>
                  <td className="py-3 px-4 font-mono text-on-surface-variant tabular-nums" data-testid="tenant-last-activity">
                    {formatLastActivity(c.lastActivityAt)}
                  </td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      {c.licenseStatus}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      data-testid="tenant-detail-open"
                      onClick={() => setSelectedTenantForDetail(c)}
                      className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface-variant hover:text-primary font-medium text-xs rounded-lg transition-colors cursor-pointer"
                    >
                      {t('developer.tenants.detailAndModules')}
                    </button>
                  </td>
                </tr>
              ))}

              {filteredCompanies.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-on-surface-variant">
                    {t('developer.tenants.noMatches')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ADD COMPANY MODAL */}
      {isAddOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-on-surface flex items-center gap-2">
                <Building2 className="w-4 h-4 text-primary" />
                <span>{provisionResult ? t('developer.tenants.modal.createdTitle') : t('developer.tenants.modal.createTitle')}</span>
              </h3>
              <button
                type="button"
                onClick={closeWizard}
                aria-label={t('common.close')}
                className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5">
              {provisionResult ? (
                <div className="space-y-4" data-testid="tenant-credentials-panel">
                  <div className="p-3 bg-amber-50 border border-amber-200/80 rounded-lg text-xs text-amber-900 leading-relaxed">
                    {t('developer.tenants.credentials.oneTimeWarning')}
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                      <span className="text-[11px] text-on-surface-variant block mb-0.5">{t('developer.tenants.credentials.usernameLabel')}</span>
                      <span data-testid="tenant-owner-username" className="font-mono text-on-surface font-semibold text-sm">{provisionResult.ownerUsername}</span>
                    </div>
                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                      <span className="text-[11px] text-on-surface-variant block mb-0.5">{t('developer.tenants.credentials.tempPasswordLabel')}</span>
                      <span data-testid="tenant-temp-password" className="font-mono text-emerald-700 font-semibold text-sm select-all">{provisionResult.temporaryPassword}</span>
                    </div>
                    <p className="text-xs text-on-surface-variant px-1">
                      {t('developer.tenants.credentials.validityNotice', { expiresAt: formatDateTime(provisionResult.passwordExpiresAt) })}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      data-testid="tenant-credentials-copy"
                      onClick={copyCredentials}
                      className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 text-primary" />
                      <span>{t('developer.tenants.credentials.copyButton')}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="tenant-credentials-done"
                      onClick={closeWizard}
                      className="px-4 py-2 bg-primary text-on-primary-container hover:bg-primary-container rounded-lg text-xs font-medium transition-colors cursor-pointer shadow-xs"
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
                      className="w-full bg-white border border-slate-200 text-on-surface text-xs rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary placeholder:text-on-surface-variant/60"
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
                      className="w-full bg-white border border-slate-200 text-on-surface text-xs rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary placeholder:text-on-surface-variant/60"
                    />
                  </Field>

                  <Field label={t('developer.tenants.form.taxNumberLabel')}>
                    <input
                      type="text"
                      data-testid="tenant-tax-input"
                      value={taxNumber}
                      onChange={(e) => setTaxNumber(e.target.value)}
                      placeholder={t('developer.tenants.form.taxNumberPlaceholder')}
                      className="w-full bg-white border border-slate-200 text-on-surface font-mono text-xs rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary placeholder:text-on-surface-variant/60"
                    />
                  </Field>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={closeWizard}
                      className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface rounded-lg text-xs font-medium transition-colors cursor-pointer"
                    >
                      {t('developer.tenants.form.cancel')}
                    </button>
                    <button
                      type="submit"
                      data-testid="tenant-save"
                      className="px-4 py-2 bg-primary text-on-primary-container hover:bg-primary-container rounded-lg text-xs font-medium transition-colors cursor-pointer shadow-xs"
                    >
                      {t('developer.tenants.form.submit')}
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
