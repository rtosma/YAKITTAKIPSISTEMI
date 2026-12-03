import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { UserPlus, Search, Pencil, Radio, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Driver } from '../../types';
import { RfidCardStatusModal } from '../../components/RfidCardStatusModal';
import { EmptyState } from '../../components/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Field, FormActions, SiteSelect, inputClass, monoInputClass } from '../../components/ui/form';
import { Modal } from '../../components/ui/Modal';

export const DriversPage: React.FC = () => {
  const { t } = useTranslation();
  const { drivers, selectedSiteFilter, addDriver, updateDriver, deleteDriver, currentCompany, vehicles, isManagerMode, currentUser, sites, rfidDenylist } = useApp();

  const availableSites = Array.from(new Set([...sites, ...currentCompany.sites.map(s => s.name)])).filter(Boolean);

  const [searchTerm, setSearchTerm] = useState('');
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
    setIsAddOpen(true);
  };

  const handleSaveAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    addDriver({
      name: name.trim(),
      tcNo: tcNo || '10000000000',
      phone: phone || '0530 000 00 00',
      licenseType,
      assignedVehiclePlate: assignedVehiclePlate || 'Yok',
      rfidCardId: `CARD-${Math.floor(800000 + Math.random() * 100000)}`,
      siteName,
      performanceScore: 90,
      status
    });

    setIsAddOpen(false);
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
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDriver || !name.trim()) return;

    updateDriver(editingDriver.id, {
      name: name.trim(),
      phone,
      tcNo,
      licenseType,
      siteName,
      assignedVehiclePlate,
      status
    });

    setEditingDriver(null);
  };

  const handleConfirmDelete = () => {
    if (deletingDriver) {
      deleteDriver(deletingDriver.id);
      setDeletingDriver(null);
    }
  };

  return (
    <div className="space-y-8">

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-black font-mono text-primary uppercase tracking-[0.2em] block mb-1">
            {t('customer.drivers.eyebrow')}
          </span>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase">
            {t('customer.drivers.title')}
          </h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">
              {t('customer.drivers.subtitle')}
            </p>
          </div>
        </div>

        <button
          data-testid="driver-add-open"
          onClick={handleOpenAdd}
          className="bg-primary-container text-on-primary-container hover:bg-primary font-black px-5 py-3 rounded-lg text-xs uppercase tracking-widest flex items-center gap-2 transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>{t('customer.drivers.addButton')}</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface-container-low border border-outline-variant/10 p-4 rounded-xl">
        <div className="relative w-full sm:w-80">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={t('customer.drivers.searchPlaceholder')}
            className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg pl-9 pr-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all placeholder:text-on-surface-variant/50"
          />
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
        </div>

        <span className="text-xs font-mono text-primary font-black uppercase tracking-wider">
          {t('customer.drivers.registeredCount', { count: filteredDrivers.length })}
        </span>
      </div>

      {/* Table */}
      <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface-container-lowest/60 border-b border-outline-variant/10 text-[10px] font-black uppercase tracking-widest text-on-surface-variant font-mono">
                <th className="py-3.5 px-4">{t('customer.drivers.table.columns.fullName')}</th>
                <th className="py-3.5 px-4">{t('customer.drivers.table.columns.phone')}</th>
                <th className="py-3.5 px-4">{t('customer.drivers.table.columns.site')}</th>
                <th className="py-3.5 px-4">{t('customer.drivers.table.columns.assignedVehicle')}</th>
                <th className="py-3.5 px-4">{t('customer.drivers.table.columns.licenseType')}</th>
                <th className="py-3.5 px-4">{t('customer.drivers.table.columns.rfidCardId')}</th>
                <th className="py-3.5 px-4">{t('customer.drivers.table.columns.performanceScore')}</th>
                <th className="py-3.5 px-4">{t('customer.drivers.table.columns.status')}</th>
                <th className="py-3.5 px-4 text-right">{t('customer.drivers.table.columns.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10 font-mono">
              {filteredDrivers.map(d => (
                <tr key={d.id} data-testid="driver-row" data-driver-name={d.name} className="hover:bg-surface-container/50 transition-colors">
                  <td className="py-3.5 px-4 font-bold text-on-surface">{d.name}</td>
                  <td className="py-3.5 px-4 text-on-surface-variant">{d.phone}</td>
                  <td className="py-3.5 px-4 text-on-surface-variant">{d.siteName}</td>
                  <td className="py-3.5 px-4 font-black text-primary text-sm">{d.assignedVehiclePlate === 'Yok' ? t('customer.drivers.none') : d.assignedVehiclePlate}</td>
                  <td className="py-3.5 px-4 text-on-surface-variant">{d.licenseType}</td>
                  <td className="py-3.5 px-4 text-secondary">
                    {d.rfidCardId}
                    {isCardBlocked(d.rfidCardId) && (
                      <span data-testid="rfid-card-blocked-badge" className="ml-2 text-[9px] font-black px-1.5 py-0.5 rounded bg-red-500/10 text-red-600 border border-red-500/20 align-middle">
                        {t('customer.drivers.cardBlockedBadge')}
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <span className="font-bold text-emerald-700">{t('customer.drivers.table.scoreOutOf', { score: d.performanceScore })}</span>
                  </td>
                  <td className="py-3.5 px-4">
                    <span className={`text-[10px] font-black px-2.5 py-1 rounded border ${
                      d.status === 'SAHADA' || d.status === 'AKTİF'
                        ? 'bg-primary-container/10 text-primary border-primary/20'
                        : 'bg-amber-500/10 text-secondary border-amber-500/20'
                    }`}>
                      {t(`customer.drivers.statuses.${d.status}`, { defaultValue: d.status })}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => handleOpenEdit(d)}
                        title={t('customer.drivers.actions.edit')}
                        className="p-1.5 text-on-surface-variant hover:text-primary hover:bg-surface-container-highest rounded-lg transition-colors cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        data-testid="rfid-card-status-open"
                        onClick={() => setRfidCardDriver(d)}
                        title={t('customer.drivers.actions.rfidStatus')}
                        className="p-1.5 text-on-surface-variant hover:text-secondary hover:bg-surface-container-highest rounded-lg transition-colors cursor-pointer"
                      >
                        <Radio className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeletingDriver(d)}
                        title={t('customer.drivers.actions.delete')}
                        className="p-1.5 text-on-surface-variant hover:text-red-600 hover:bg-red-500/20 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {filteredDrivers.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-6">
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
          <form onSubmit={handleSaveAdd} className="space-y-4">
            <Field label={t('customer.drivers.form.fullNameLabel')}>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                data-testid="driver-name-input"
                placeholder={t('customer.drivers.form.fullNamePlaceholder')}
                className={inputClass}
                required
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('customer.drivers.form.phoneNumberLabel')}>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  data-testid="driver-phone-input"
                  placeholder={t('customer.drivers.form.phonePlaceholder')}
                  className={monoInputClass}
                />
              </Field>
              <Field label={t('customer.drivers.form.tcNoLabel')}>
                <input
                  type="text"
                  value={tcNo}
                  onChange={(e) => setTcNo(e.target.value)}
                  data-testid="driver-tc-input"
                  placeholder={t('customer.drivers.form.tcNoPlaceholder')}
                  className={monoInputClass}
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('customer.drivers.form.licenseTypeLabel')}>
                <select
                  value={licenseType}
                  onChange={(e) => setLicenseType(e.target.value)}
                  className={inputClass}
                >
                  <option value="CE Sınıfı Ağır Vasıta" className="bg-surface-container-low text-on-surface">{t('customer.drivers.licenses.ce')}</option>
                  <option value="C Sınıfı Kamyon" className="bg-surface-container-low text-on-surface">{t('customer.drivers.licenses.c')}</option>
                  <option value="G Sınıfı İş Makinesi (Ekskavatör)" className="bg-surface-container-low text-on-surface">{t('customer.drivers.licenses.gExcavator')}</option>
                  <option value="G Sınıfı İş Makinesi (Dozer)" className="bg-surface-container-low text-on-surface">{t('customer.drivers.licenses.gDozer')}</option>
                  <option value="B Sınıfı Binek" className="bg-surface-container-low text-on-surface">{t('customer.drivers.licenses.b')}</option>
                </select>
              </Field>

              <Field label={t('customer.drivers.form.siteLabel')}>
                <SiteSelect testId="driver-site-select" value={siteName} onChange={setSiteName} sites={availableSites} />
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

            <FormActions testId="driver-save" onCancel={() => setIsAddOpen(false)} submitLabel={t('customer.drivers.addModal.submit')} />
          </form>
        </Modal>
      )}

      {/* MODAL 2: EDIT DRIVER */}
      {editingDriver && (
        <Modal icon="edit" title={t('customer.drivers.editModal.title')} onClose={() => setEditingDriver(null)}>
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <Field label={t('customer.drivers.form.fullNameLabel')}>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
                required
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('customer.drivers.form.phoneLabel')}>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={monoInputClass}
                />
              </Field>
              <Field label={t('customer.drivers.form.licenseTypeLabel')}>
                <input
                  type="text"
                  value={licenseType}
                  onChange={(e) => setLicenseType(e.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('customer.drivers.form.siteLabel')}>
                <SiteSelect value={siteName} onChange={setSiteName} sites={availableSites} />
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

            <FormActions onCancel={() => setEditingDriver(null)} submitLabel={t('customer.drivers.editModal.submit')} />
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
