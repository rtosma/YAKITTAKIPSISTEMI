import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { UserPlus, Search, Pencil, Radio, Trash2, Columns3, AlertCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Driver } from '../../types';
import { isValidTCKN } from '../../utils/validation';
import { RfidCardStatusModal } from '../../components/modals/RfidCardStatusModal';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Field, FormActions, SiteSelect, inputClass, monoInputClass } from '../../components/ui/form';
import { Modal } from '../../components/ui/Modal';

type DriverFieldErrors = Partial<Record<'name' | 'phone' | 'tcNo' | 'licenseType' | 'siteName', string>>;

const errorInputOverride = 'border-red-500 focus:border-red-500 focus:ring-red-500/20';

export const DriversPage: React.FC = () => {
  const { t } = useTranslation();
  const { drivers, selectedSiteFilter, addDriver, updateDriver, deleteDriver, currentCompany, vehicles, isManagerMode, currentUser, sites, rfidDenylist } = useApp();

  const availableSites = Array.from(new Set([...sites, ...currentCompany.sites.map(s => s.name)])).filter(Boolean);

  const [searchTerm, setSearchTerm] = useState('');
  const [colsOpen, setColsOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState({ license: true, rfid: true, score: true });
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [deletingDriver, setDeletingDriver] = useState<Driver | null>(null);
  // FE-808: AUTH-210 kart kayıp/blokaj/değiştirme akışı.
  const [rfidCardDriver, setRfidCardDriver] = useState<Driver | null>(null);
  const isCardBlocked = (cardUid: string) => rfidDenylist.some((r) => r.card_uid === cardUid && r.status !== 'REPLACED');

  // Form Fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [tcNo, setTcNo] = useState('');
  const [licenseType, setLicenseType] = useState('CE Sınıfı Ağır Vasıta');
  const [siteName, setSiteName] = useState(availableSites[0] || 'Gebze Ana Şantiye');
  const [assignedVehiclePlate, setAssignedVehiclePlate] = useState('Yok');
  const [status, setStatus] = useState<Driver['status']>('SAHADA');
  const [fieldErrors, setFieldErrors] = useState<DriverFieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const clearFieldError = (field: keyof DriverFieldErrors) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const validateDriverForm = (mode: 'add' | 'edit'): DriverFieldErrors => {
    const errors: DriverFieldErrors = {};
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    const trimmedTc = tcNo.trim();

    if (!trimmedName) {
      errors.name = t('customer.drivers.validation.required');
    } else if (trimmedName.length < 3) {
      errors.name = t('customer.drivers.validation.nameMin');
    }

    if (!trimmedPhone) {
      errors.phone = t('customer.drivers.validation.required');
    } else if (trimmedPhone.length < 10) {
      errors.phone = t('customer.drivers.validation.phoneMin');
    }

    if (mode === 'add') {
      if (!trimmedTc) {
        errors.tcNo = t('customer.drivers.validation.required');
      } else if (!/^\d{11}$/.test(trimmedTc)) {
        errors.tcNo = t('customer.drivers.validation.tcFormat');
      } else if (!isValidTCKN(trimmedTc)) {
        errors.tcNo = t('customer.drivers.validation.tcInvalid');
      }
    }

    if (!licenseType.trim()) {
      errors.licenseType = t('customer.drivers.validation.required');
    }

    if (!siteName.trim()) {
      errors.siteName = t('customer.drivers.validation.required');
    }

    return errors;
  };

  const renderFieldError = (field: keyof DriverFieldErrors) => {
    const msg = fieldErrors[field];
    if (!msg) return null;
    return (
      <p data-testid={`driver-error-${field}`} className="text-[11px] font-medium text-red-600 mt-1 flex items-center gap-1">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{msg}</span>
      </p>
    );
  };

  const filteredDrivers = drivers
    .filter(d => selectedSiteFilter === 'TÜMÜ' || d.siteName === selectedSiteFilter)
    .filter(d => 
      d.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
      d.phone.includes(searchTerm) ||
      d.assignedVehiclePlate.toLowerCase().includes(searchTerm.toLowerCase())
    );

  const handleOpenAdd = () => {
    setName('');
    setPhone('');
    setTcNo('');
    setLicenseType('CE Sınıfı Ağır Vasıta');
    setSiteName(!isManagerMode && currentUser?.siteName ? currentUser.siteName : (selectedSiteFilter === 'TÜMÜ' ? currentCompany.sites[0]?.name || 'Gebze Ana Şantiye' : selectedSiteFilter));
    setAssignedVehiclePlate('Yok');
    setStatus('SAHADA');
    setFieldErrors({});
    setIsAddOpen(true);
  };

  const handleSaveAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const errors = validateDriverForm('add');
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const ok = await addDriver({
        name: name.trim(),
        tcNo: tcNo.trim(),
        phone: phone.trim(),
        licenseType: licenseType.trim(),
        assignedVehiclePlate: assignedVehiclePlate || 'Yok',
        rfidCardId: `CARD-${Math.floor(800000 + Math.random() * 100000)}`,
        siteName: siteName.trim(),
        performanceScore: 90,
        status
      });
      if (ok) {
        setIsAddOpen(false);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenEdit = (d: Driver) => {
    setEditingDriver(d);
    setName(d.name);
    setPhone(d.phone);
    setTcNo(d.tcNo);
    setLicenseType(d.licenseType);
    setSiteName(d.siteName);
    setAssignedVehiclePlate(d.assignedVehiclePlate);
    setStatus(d.status);
    setFieldErrors({});
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDriver || isSubmitting) return;

    const errors = validateDriverForm('edit');
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const ok = await updateDriver(editingDriver.id, {
        name: name.trim(),
        phone: phone.trim(),
        tcNo: tcNo.trim(),
        licenseType: licenseType.trim(),
        siteName: siteName.trim(),
        assignedVehiclePlate,
        status
      });
      if (ok) {
        setEditingDriver(null);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = () => {
    if (deletingDriver) {
      deleteDriver(deletingDriver.id);
      setDeletingDriver(null);
    }
  };

  const colSpan = 6 + (visibleCols.license ? 1 : 0) + (visibleCols.rfid ? 1 : 0) + (visibleCols.score ? 1 : 0);

  return (
    <div className="space-y-3">

      {/* Tek Satır Araç Çubuğu (12.7 Kullanıcılar Ekranı düzeni) */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h1 className="text-base font-semibold text-on-surface tracking-tight">
            {t('customer.drivers.title')}
          </h1>
          <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-full bg-slate-100 text-on-surface-variant tabular-nums">
            {t('common.counts.driver', { count: filteredDrivers.length })}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('customer.drivers.searchPlaceholder')}
              className="w-48 sm:w-56 bg-white border border-slate-200 text-on-surface text-xs rounded-lg pl-8 pr-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
            />
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none" />
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setColsOpen((v) => !v)}
              className="px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>{t('common.columns')}</span>
            </button>
            {colsOpen && (
              <div className="absolute right-0 mt-1 w-44 bg-white border border-slate-200 rounded-lg shadow-lg p-2 z-20 space-y-1 text-xs">
                {([
                  ['rfid', t('customer.drivers.table.rfidShort')],
                  ['license', t('customer.drivers.table.columns.licenseType')],
                  ['score', t('customer.drivers.table.columns.performanceScore')],
                ] as const).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-surface-container cursor-pointer text-on-surface">
                    <input
                      type="checkbox"
                      checked={visibleCols[key]}
                      onChange={() => setVisibleCols((p) => ({ ...p, [key]: !p[key] }))}
                      className="accent-primary-container rounded cursor-pointer"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="driver-add-open"
            onClick={handleOpenAdd}
            className="bg-primary text-on-primary-container hover:bg-primary-container font-medium px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-xs"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{t('customer.drivers.addButton')}</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-xs font-medium text-on-surface-variant">
                <th className="py-2.5 px-4 font-medium">{t('customer.drivers.table.columns.fullName')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.drivers.table.columns.phone')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.drivers.table.siteShort')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.drivers.table.vehicleShort')}</th>
                {visibleCols.license && <th className="py-2.5 px-4 font-medium">{t('customer.drivers.table.licenseShort')}</th>}
                {visibleCols.rfid && <th className="py-2.5 px-4 font-medium">{t('customer.drivers.table.rfidShort')}</th>}
                {visibleCols.score && <th className="py-2.5 px-4 font-medium text-right">{t('customer.drivers.table.scoreShort')}</th>}
                <th className="py-2.5 px-4 font-medium">{t('customer.drivers.table.columns.status')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('customer.drivers.table.columns.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDrivers.map(d => (
                <tr key={d.id} data-testid="driver-row" data-driver-name={d.name} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-4 font-medium text-on-surface">{d.name}</td>
                  <td className="py-3 px-4 font-mono text-on-surface-variant whitespace-nowrap tabular-nums">{d.phone}</td>
                  <td className="py-3 px-4 text-on-surface-variant">{d.siteName}</td>
                  <td className="py-3 px-4 font-mono font-semibold text-on-surface whitespace-nowrap">{d.assignedVehiclePlate === 'Yok' ? t('customer.drivers.none') : d.assignedVehiclePlate}</td>
                  {visibleCols.license && <td className="py-3 px-4 text-on-surface-variant">{d.licenseType}</td>}
                  {visibleCols.rfid && (
                    <td className="py-3 px-4 font-mono text-on-surface-variant whitespace-nowrap">
                      {d.rfidCardId}
                      {isCardBlocked(d.rfidCardId) && (
                        <span data-testid="rfid-card-blocked-badge" className="ml-1.5 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-red-50 text-red-600 border border-red-200/70 align-middle">
                          {t('customer.drivers.blockedShort')}
                        </span>
                      )}
                    </td>
                  )}
                  {visibleCols.score && (
                    <td className="py-3 px-4 font-mono text-right font-semibold text-emerald-700 tabular-nums">{t('customer.drivers.table.scoreOutOf', { score: d.performanceScore })}</td>
                  )}
                  <td className="py-3 px-4">
                    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                      d.status === 'SAHADA' || d.status === 'AKTİF'
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${
                        d.status === 'SAHADA' || d.status === 'AKTİF' ? 'bg-emerald-500' : 'bg-amber-500'
                      }`} />
                      {t(`customer.drivers.statuses.${d.status}`, { defaultValue: d.status })}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-0.5">
                      <button
                        onClick={() => handleOpenEdit(d)}
                        title={t('customer.drivers.actions.edit')}
                        className="p-1.5 text-on-surface-variant hover:text-primary hover:bg-surface-container-high rounded-md transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        data-testid="rfid-card-status-open"
                        onClick={() => setRfidCardDriver(d)}
                        title={t('customer.drivers.actions.rfidStatus')}
                        className="p-1.5 text-on-surface-variant hover:text-secondary hover:bg-surface-container-high rounded-md transition-colors cursor-pointer"
                      >
                        <Radio className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setDeletingDriver(d)}
                        title={t('customer.drivers.actions.delete')}
                        className="p-1.5 text-on-surface-variant hover:text-red-600 hover:bg-red-500/10 rounded-md transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {filteredDrivers.length === 0 && (
                <tr>
                  <td colSpan={colSpan} className="py-6">
                    <EmptyState
                      icon="badge"
                      title={drivers.length === 0 ? t('customer.drivers.empty.noDriversTitle') : t('customer.drivers.empty.noMatchesTitle')}
                      description={drivers.length === 0 ? t('customer.drivers.empty.noDriversDescription') : undefined}
                      actionLabel={drivers.length === 0 ? t('customer.drivers.empty.addFirstAction') : undefined}
                      onAction={drivers.length === 0 ? handleOpenAdd : undefined}
                      testId="drivers-empty"
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL 1: ADD DRIVER */}
      {isAddOpen && (
        <Modal icon="badge" title={t('customer.drivers.addModal.title')} onClose={() => setIsAddOpen(false)}>
          <form onSubmit={handleSaveAdd} noValidate className="space-y-4">
            <Field label={t('customer.drivers.form.fullNameLabel')}>
              <input
                type="text"
                value={name}
                onChange={(e) => { setName(e.target.value); clearFieldError('name'); }}
                data-testid="driver-name-input"
                aria-invalid={Boolean(fieldErrors.name)}
                placeholder={t('customer.drivers.form.fullNamePlaceholder')}
                className={`${inputClass} ${fieldErrors.name ? errorInputOverride : ''}`}
                required
              />
              {renderFieldError('name')}
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('customer.drivers.form.phoneNumberLabel')}>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => { setPhone(e.target.value); clearFieldError('phone'); }}
                  data-testid="driver-phone-input"
                  aria-invalid={Boolean(fieldErrors.phone)}
                  placeholder={t('customer.drivers.form.phonePlaceholder')}
                  className={`${monoInputClass} ${fieldErrors.phone ? errorInputOverride : ''}`}
                  required
                />
                {renderFieldError('phone')}
              </Field>
              <Field label={t('customer.drivers.form.tcNoLabel')}>
                <input
                  type="text"
                  value={tcNo}
                  onChange={(e) => { setTcNo(e.target.value); clearFieldError('tcNo'); }}
                  data-testid="driver-tc-input"
                  aria-invalid={Boolean(fieldErrors.tcNo)}
                  placeholder={t('customer.drivers.form.tcNoPlaceholder')}
                  className={`${monoInputClass} ${fieldErrors.tcNo ? errorInputOverride : ''}`}
                  required
                />
                {renderFieldError('tcNo')}
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('customer.drivers.form.licenseTypeLabel')}>
                <select
                  value={licenseType}
                  onChange={(e) => { setLicenseType(e.target.value); clearFieldError('licenseType'); }}
                  className={`${inputClass} ${fieldErrors.licenseType ? errorInputOverride : ''}`}
                >
                  <option value="CE Sınıfı Ağır Vasıta" className="bg-surface-container-low text-on-surface">{t('customer.drivers.licenses.ce')}</option>
                  <option value="C Sınıfı Kamyon" className="bg-surface-container-low text-on-surface">{t('customer.drivers.licenses.c')}</option>
                  <option value="G Sınıfı İş Makinesi (Ekskavatör)" className="bg-surface-container-low text-on-surface">{t('customer.drivers.licenses.gExcavator')}</option>
                  <option value="G Sınıfı İş Makinesi (Dozer)" className="bg-surface-container-low text-on-surface">{t('customer.drivers.licenses.gDozer')}</option>
                  <option value="B Sınıfı Binek" className="bg-surface-container-low text-on-surface">{t('customer.drivers.licenses.b')}</option>
                </select>
                {renderFieldError('licenseType')}
              </Field>

              <Field label={t('customer.drivers.form.siteLabel')}>
                <SiteSelect testId="driver-site-select" value={siteName} onChange={(val) => { setSiteName(val); clearFieldError('siteName'); }} sites={availableSites} />
                {renderFieldError('siteName')}
              </Field>
            </div>

            <Field label={t('customer.drivers.form.assignedVehiclePlateLabel')}>
              <select
                data-testid="driver-vehicle-select"
                value={assignedVehiclePlate}
                onChange={(e) => setAssignedVehiclePlate(e.target.value)}
                className={monoInputClass}
              >
                <option value="Yok" className="bg-surface-container-low text-on-surface">{t('customer.drivers.form.noVehicleAssigned')}</option>
                {vehicles
                  .filter(v => isManagerMode || v.siteName === (currentUser?.siteName || siteName))
                  .map(v => (
                    <option key={v.id} value={v.plate} className="bg-surface-container-low text-on-surface">
                      {v.plate} ({v.brandModel})
                    </option>
                  ))}
              </select>
            </Field>

            <FormActions testId="driver-save" onCancel={() => setIsAddOpen(false)} submitLabel={isSubmitting ? t('common.saving') : t('customer.drivers.addModal.submit')} />
          </form>
        </Modal>
      )}

      {/* MODAL 2: EDIT DRIVER */}
      {editingDriver && (
        <Modal icon="edit" title={t('customer.drivers.editModal.title')} onClose={() => setEditingDriver(null)}>
          <form onSubmit={handleSaveEdit} noValidate className="space-y-4">
            <Field label={t('customer.drivers.form.fullNameLabel')}>
              <input
                type="text"
                value={name}
                onChange={(e) => { setName(e.target.value); clearFieldError('name'); }}
                aria-invalid={Boolean(fieldErrors.name)}
                className={`${inputClass} ${fieldErrors.name ? errorInputOverride : ''}`}
                required
              />
              {renderFieldError('name')}
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('customer.drivers.form.phoneLabel')}>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => { setPhone(e.target.value); clearFieldError('phone'); }}
                  aria-invalid={Boolean(fieldErrors.phone)}
                  className={`${monoInputClass} ${fieldErrors.phone ? errorInputOverride : ''}`}
                  required
                />
                {renderFieldError('phone')}
              </Field>
              <Field label={t('customer.drivers.form.licenseTypeLabel')}>
                <input
                  type="text"
                  value={licenseType}
                  onChange={(e) => { setLicenseType(e.target.value); clearFieldError('licenseType'); }}
                  aria-invalid={Boolean(fieldErrors.licenseType)}
                  className={`${inputClass} ${fieldErrors.licenseType ? errorInputOverride : ''}`}
                  required
                />
                {renderFieldError('licenseType')}
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('customer.drivers.form.siteLabel')}>
                <SiteSelect value={siteName} onChange={(val) => { setSiteName(val); clearFieldError('siteName'); }} sites={availableSites} />
                {renderFieldError('siteName')}
              </Field>

              <Field label={t('customer.drivers.form.assignedVehicleLabel')}>
                <select
                  value={assignedVehiclePlate}
                  onChange={(e) => setAssignedVehiclePlate(e.target.value)}
                  className={monoInputClass}
                >
                  <option value="Yok" className="bg-surface-container-low text-on-surface">{t('customer.drivers.none')}</option>
                  {vehicles
                    .filter(v => isManagerMode || v.siteName === (currentUser?.siteName || siteName))
                    .map(v => (
                      <option key={v.id} value={v.plate} className="bg-surface-container-low text-on-surface">
                        {v.plate} ({v.brandModel})
                      </option>
                    ))}
                </select>
              </Field>
            </div>

            <FormActions onCancel={() => setEditingDriver(null)} submitLabel={isSubmitting ? t('common.saving') : t('customer.drivers.editModal.submit')} />
          </form>
        </Modal>
      )}

      {/* MODAL 3: DELETE CONFIRMATION */}
      {deletingDriver && (
        <ConfirmDialog
          title={t('customer.drivers.deleteModal.title')}
          confirmLabel={t('customer.drivers.deleteModal.confirm')}
          onCancel={() => setDeletingDriver(null)}
          onConfirm={handleConfirmDelete}
          warning={deletingDriver.assignedVehiclePlate !== 'Yok' && (
            <Trans
              i18nKey="customer.drivers.deleteModal.warning"
              values={{ plate: deletingDriver.assignedVehiclePlate }}
              components={{ plate: <span className="font-bold" /> }}
            />
          )}
        >
          <Trans
            i18nKey="customer.drivers.deleteModal.description"
            values={{ name: deletingDriver.name }}
            components={{ name: <span className="font-bold text-on-surface" /> }}
          />
        </ConfirmDialog>
      )}

      {rfidCardDriver && (
        <RfidCardStatusModal cardUid={rfidCardDriver.rfidCardId} entityLabel={rfidCardDriver.name} onClose={() => setRfidCardDriver(null)} />
      )}

    </div>
  );
};
