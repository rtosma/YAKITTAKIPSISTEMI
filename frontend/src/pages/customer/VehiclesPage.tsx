import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Plus, Search, Wrench, Pencil, Radio, Ban, AlertCircle, Columns3 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Vehicle } from '../../types';
import { isValidPlate } from '../../utils/validation';
import { VehicleMaintenanceModal } from '../../components/VehicleMaintenanceModal';
import { RfidCardStatusModal } from '../../components/RfidCardStatusModal';
import { EmptyState } from '../../components/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Field, FormActions, SiteSelect, inputClass, monoInputClass } from '../../components/ui/form';
import { Modal } from '../../components/ui/Modal';

export const VehiclesPage: React.FC = () => {
  const { t } = useTranslation();
  const { vehicles, selectedSiteFilter, addVehicle, updateVehicle, deleteVehicle, currentCompany, drivers, sites, rfidDenylist } = useApp();

  const availableSites = Array.from(new Set([...sites, ...currentCompany.sites.map(s => s.name)])).filter(Boolean);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'TÜMÜ' | 'AKTİF' | 'PASİF'>('TÜMÜ');
  const [colsOpen, setColsOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState({ rfid: true, capacity: false });
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [deletingVehicle, setDeletingVehicle] = useState<Vehicle | null>(null);
  // FLEET-1407 AC: "Bakım kayıtları araç kartında listelenmelidir."
  const [maintenanceVehicle, setMaintenanceVehicle] = useState<Vehicle | null>(null);
  // FE-808: AUTH-210 kart kayıp/blokaj/değiştirme akışı.
  const [rfidCardVehicle, setRfidCardVehicle] = useState<Vehicle | null>(null);
  const isCardBlocked = (cardUid: string) => rfidDenylist.some((r) => r.card_uid === cardUid && r.status !== 'REPLACED');

  // Form Fields
  const [plate, setPlate] = useState('');
  const [brandModel, setBrandModel] = useState('');
  const [type, setType] = useState<Vehicle['type']>('Kamyon');
  const [siteName, setSiteName] = useState(availableSites[0] || 'Gebze Ana Şantiye');
  const [assignedDriver, setAssignedDriver] = useState('');
  const [fuelCapacityLiters, setFuelCapacityLiters] = useState(450);
  const [status, setStatus] = useState<'AKTİF' | 'BAKIMDA' | 'PASİF' | 'BLOKE'>('AKTİF');
  const [plateError, setPlateError] = useState('');

  const filteredVehicles = vehicles
    .filter(v => selectedSiteFilter === 'TÜMÜ' || v.siteName === selectedSiteFilter)
    .filter(v => {
      if (statusFilter === 'AKTİF') return v.status === 'AKTİF';
      if (statusFilter === 'PASİF') return v.status !== 'AKTİF';
      return true;
    })
    .filter(v =>
      v.plate.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.brandModel.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.assignedDriver.toLowerCase().includes(searchTerm.toLowerCase())
    );

  const colSpan = 7 + (visibleCols.rfid ? 1 : 0) + (visibleCols.capacity ? 1 : 0);

  const handleOpenAdd = () => {
    setPlate('');
    setPlateError('');
    setBrandModel('');
    setType('Kamyon');
    setSiteName(selectedSiteFilter === 'TÜMÜ' ? availableSites[0] || 'Gebze Ana Şantiye' : selectedSiteFilter);
    setAssignedDriver(drivers[0]?.name || 'Atanmadı');
    setFuelCapacityLiters(450);
    setStatus('AKTİF');
    setIsAddOpen(true);
  };

  const handleSaveAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setPlateError('');

    if (!isValidPlate(plate)) {
      setPlateError(t('customer.vehicles.errors.invalidPlate'));
      return;
    }

    addVehicle({
      plate: plate.toUpperCase().trim(),
      brandModel: brandModel || 'Volvo FMX 460',
      type,
      rfidTag: `TAG-${Math.floor(100000 + Math.random() * 900000)}`,
      assignedDriver: assignedDriver || 'Atanmadı',
      siteName,
      fuelCapacityLiters: Number(fuelCapacityLiters),
      lastRefuelDate: new Date().toISOString().split('T')[0],
      lastRefuelLiters: 0,
      status
    });

    setIsAddOpen(false);
  };

  const handleOpenEdit = (v: Vehicle) => {
    setEditingVehicle(v);
    setPlate(v.plate);
    setPlateError('');
    setBrandModel(v.brandModel);
    setType(v.type);
    setSiteName(v.siteName);
    setAssignedDriver(v.assignedDriver);
    setFuelCapacityLiters(v.fuelCapacityLiters);
    setStatus(v.status);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    setPlateError('');

    if (!editingVehicle) return;

    if (!isValidPlate(plate)) {
      setPlateError(t('customer.vehicles.errors.invalidPlate'));
      return;
    }

    updateVehicle(editingVehicle.id, {
      plate: plate.toUpperCase().trim(),
      brandModel,
      type,
      siteName,
      assignedDriver,
      fuelCapacityLiters: Number(fuelCapacityLiters),
      status
    });

    setEditingVehicle(null);
  };

  const handleConfirmDelete = () => {
    if (deletingVehicle) {
      deleteVehicle(deletingVehicle.id);
      setDeletingVehicle(null);
    }
  };

  return (
    <div className="space-y-3">

      {/* Tek Satır Araç Çubuğu (12.5 Araçlar Ekranı düzeni) */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h1 className="text-base font-semibold text-on-surface tracking-tight">
            {t('customer.vehicles.title')}
          </h1>
          <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-full bg-slate-100 text-on-surface-variant tabular-nums">
            {t('common.counts.vehicle', { count: filteredVehicles.length })}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('customer.vehicles.searchPlaceholder')}
              className="w-48 sm:w-56 bg-white border border-slate-200 text-on-surface text-xs rounded-lg pl-8 pr-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
            />
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none" />
          </div>

          <select
            aria-label={t('customer.vehicles.statusFilter.aria')}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'TÜMÜ' | 'AKTİF' | 'PASİF')}
            className="bg-white border border-slate-200 text-on-surface text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
          >
            <option value="TÜMÜ">{t('customer.vehicles.statusFilter.all')}</option>
            <option value="AKTİF">{t('customer.vehicles.statusFilter.active')}</option>
            <option value="PASİF">{t('customer.vehicles.statusFilter.passive')}</option>
          </select>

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
              <div className="absolute right-0 mt-1 w-40 bg-white border border-slate-200 rounded-lg shadow-lg p-2 z-20 space-y-1 text-xs">
                <label className="flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-50 cursor-pointer text-on-surface">
                  <input
                    type="checkbox"
                    checked={visibleCols.rfid}
                    onChange={() => setVisibleCols((p) => ({ ...p, rfid: !p.rfid }))}
                    className="accent-primary rounded cursor-pointer"
                  />
                  <span>{t('customer.vehicles.table.columns.rfidTag')}</span>
                </label>
                <label className="flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-50 cursor-pointer text-on-surface">
                  <input
                    type="checkbox"
                    checked={visibleCols.capacity}
                    onChange={() => setVisibleCols((p) => ({ ...p, capacity: !p.capacity }))}
                    className="accent-primary rounded cursor-pointer"
                  />
                  <span>{t('customer.vehicles.table.columns.fuelCapacity')}</span>
                </label>
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="vehicle-add-open"
            onClick={handleOpenAdd}
            className="bg-primary text-on-primary-container hover:bg-primary-container font-medium px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('customer.vehicles.addButton')}</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-xs font-medium text-on-surface-variant">
                <th className="py-2.5 px-4 font-medium">{t('customer.vehicles.table.columns.plate')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.vehicles.table.columns.brandModel')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.vehicles.table.category')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.vehicles.table.siteShort')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.vehicles.table.driverShort')}</th>
                {visibleCols.rfid && <th className="py-2.5 px-4 font-medium">RFID</th>}
                {visibleCols.capacity && <th className="py-2.5 px-4 font-medium text-right">{t('customer.vehicles.table.capacityShort')}</th>}
                <th className="py-2.5 px-4 font-medium">{t('customer.vehicles.table.columns.status')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('customer.vehicles.table.columns.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredVehicles.map(v => (
                <tr key={v.id} data-testid="vehicle-row" data-plate={v.plate} data-vehicle-status={v.status} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-4 font-mono font-semibold text-on-surface whitespace-nowrap">{v.plate}</td>
                  <td className="py-3 px-4 text-on-surface font-medium">{v.brandModel}</td>
                  <td className="py-3 px-4 text-on-surface-variant">{t(`customer.vehicles.types.${v.type}`, { defaultValue: v.type })}</td>
                  <td className="py-3 px-4 text-on-surface-variant">{v.siteName}</td>
                  <td className="py-3 px-4 text-on-surface">{v.assignedDriver === 'Atanmadı' ? t('customer.vehicles.unassigned') : v.assignedDriver}</td>
                  {visibleCols.rfid && (
                    <td className="py-3 px-4 font-mono text-on-surface-variant whitespace-nowrap">
                      {v.rfidTag}
                      {isCardBlocked(v.rfidTag) && (
                        <span data-testid="rfid-card-blocked-badge" className="ml-1.5 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-red-50 text-red-600 border border-red-200/70 align-middle">
                          {t('customer.vehicles.blockedShort')}
                        </span>
                      )}
                    </td>
                  )}
                  {visibleCols.capacity && (
                    <td className="py-3 px-4 font-mono text-right text-on-surface font-medium whitespace-nowrap tabular-nums">{v.fuelCapacityLiters} L</td>
                  )}
                  <td className="py-3 px-4">
                    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                      v.status === 'AKTİF'
                        ? 'text-emerald-700'
                        : v.status === 'BLOKE'
                        ? 'text-red-600'
                        : 'text-amber-700'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${
                        v.status === 'AKTİF'
                          ? 'bg-emerald-500'
                          : v.status === 'BLOKE'
                          ? 'bg-red-500'
                          : 'bg-amber-500'
                      }`} />
                      {t(`customer.vehicles.statuses.${v.status}`, { defaultValue: v.status })}
                    </span>
                  </td>
                  <td className="py-2.5 px-3.5 text-right">
                    <div className="flex items-center justify-end gap-0.5">
                      <button
                        onClick={() => setMaintenanceVehicle(v)}
                        title={t('customer.vehicles.actions.maintenanceHistory')}
                        className="p-1.5 text-on-surface-variant hover:text-emerald-700 hover:bg-surface-container-high rounded-md transition-colors cursor-pointer"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleOpenEdit(v)}
                        title={t('customer.vehicles.actions.edit')}
                        className="p-1.5 text-on-surface-variant hover:text-primary hover:bg-surface-container-high rounded-md transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        data-testid="rfid-card-status-open"
                        onClick={() => setRfidCardVehicle(v)}
                        title={t('customer.vehicles.actions.rfidStatus')}
                        className="p-1.5 text-on-surface-variant hover:text-secondary hover:bg-surface-container-high rounded-md transition-colors cursor-pointer"
                      >
                        <Radio className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setDeletingVehicle(v)}
                        title={t('customer.vehicles.actions.deactivate')}
                        className="p-1.5 text-on-surface-variant hover:text-red-600 hover:bg-red-500/10 rounded-md transition-colors cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {filteredVehicles.length === 0 && (
                <tr>
                  <td colSpan={colSpan} className="py-6">
                    <EmptyState
                      icon="local_shipping"
                      title={vehicles.length === 0 ? t('customer.vehicles.empty.noVehiclesTitle') : t('customer.vehicles.empty.noMatchesTitle')}
                      description={vehicles.length === 0 ? t('customer.vehicles.empty.noVehiclesDescription') : undefined}
                      actionLabel={vehicles.length === 0 ? t('customer.vehicles.empty.addFirstAction') : undefined}
                      onAction={vehicles.length === 0 ? handleOpenAdd : undefined}
                      testId="vehicles-empty"
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL 1: ADD VEHICLE */}
      {isAddOpen && (
        <Modal icon="local_shipping" title={t('customer.vehicles.addModal.title')} onClose={() => setIsAddOpen(false)}>
          <form onSubmit={handleSaveAdd} className="space-y-4">
            <Field label={t('customer.vehicles.form.plateLabel')}>
              <input
                type="text"
                value={plate}
                onChange={(e) => {
                  setPlate(e.target.value);
                  if (plateError) setPlateError('');
                }}
                data-testid="vehicle-plate-input"
                placeholder={t('customer.vehicles.form.platePlaceholder')}
                className={`w-full bg-surface-container-lowest border ${plateError ? 'border-red-400' : 'border-outline-variant/20'} text-on-surface font-mono text-sm rounded-lg p-3 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all`}
                required
              />
              {plateError && (
                <p className="text-[11px] font-bold text-red-600 mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{plateError}</span>
                </p>
              )}
            </Field>

            <Field label={t('customer.vehicles.form.brandModelLabel')}>
              <input
                type="text"
                value={brandModel}
                onChange={(e) => setBrandModel(e.target.value)}
                data-testid="vehicle-brand-input"
                placeholder={t('customer.vehicles.form.brandModelPlaceholder')}
                className={inputClass}
                required
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('customer.vehicles.form.typeLabel')}>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as any)}
                  className={inputClass}
                >
                  <option value="Kamyon" className="bg-surface-container-low text-on-surface">{t('customer.vehicles.types.Kamyon')}</option>
                  <option value="Ekskavatör" className="bg-surface-container-low text-on-surface">{t('customer.vehicles.types.Ekskavatör')}</option>
                  <option value="Dozer" className="bg-surface-container-low text-on-surface">{t('customer.vehicles.types.Dozer')}</option>
                  <option value="Silindir" className="bg-surface-container-low text-on-surface">{t('customer.vehicles.types.Silindir')}</option>
                  <option value="Beton Mikseri" className="bg-surface-container-low text-on-surface">{t('customer.vehicles.types.Beton Mikseri')}</option>
                  <option value="Binek Hizmet" className="bg-surface-container-low text-on-surface">{t('customer.vehicles.types.Binek Hizmet')}</option>
                </select>
              </Field>

              <Field label={t('customer.vehicles.form.siteLabel')}>
                <SiteSelect testId="vehicle-site-select" value={siteName} onChange={setSiteName} sites={availableSites} />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('customer.vehicles.form.fuelCapacityLabel')}>
                <input
                  type="number"
                  value={fuelCapacityLiters}
                  onChange={(e) => setFuelCapacityLiters(Number(e.target.value))}
                  className={monoInputClass}
                  required
                />
              </Field>

              <Field label={t('customer.vehicles.form.driverLabel')}>
                <select
                  data-testid="vehicle-driver-select"
                  value={assignedDriver}
                  onChange={(e) => setAssignedDriver(e.target.value)}
                  className={inputClass}
                >
                  <option value="Atanmadı" className="bg-surface-container-low text-on-surface">{t('customer.vehicles.unassigned')}</option>
                  {drivers.map(d => (
                    <option key={d.id} value={d.name} className="bg-surface-container-low text-on-surface">
                      {d.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <FormActions testId="vehicle-save" onCancel={() => setIsAddOpen(false)} submitLabel={t('customer.vehicles.addModal.submit')} />
          </form>
        </Modal>
      )}

      {/* MODAL 2: EDIT VEHICLE */}
      {editingVehicle && (
        <Modal icon="edit" title={t('customer.vehicles.editModal.title')} onClose={() => setEditingVehicle(null)}>
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <Field label={t('customer.vehicles.form.plateLabel')}>
              <input
                type="text"
                value={plate}
                onChange={(e) => setPlate(e.target.value)}
                className={monoInputClass}
                required
              />
            </Field>

            <Field label={t('customer.vehicles.form.brandModelLabel')}>
              <input
                type="text"
                value={brandModel}
                onChange={(e) => setBrandModel(e.target.value)}
                className={inputClass}
                required
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('customer.vehicles.form.siteLabel')}>
                <SiteSelect value={siteName} onChange={setSiteName} sites={availableSites} />
              </Field>

              <Field label={t('customer.vehicles.form.driverLabel')}>
                <select
                  value={assignedDriver}
                  onChange={(e) => setAssignedDriver(e.target.value)}
                  className={inputClass}
                >
                  <option value="Atanmadı" className="bg-surface-container-low text-on-surface">{t('customer.vehicles.unassigned')}</option>
                  {drivers.map(d => (
                    <option key={d.id} value={d.name} className="bg-surface-container-low text-on-surface">
                      {d.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('customer.vehicles.form.fuelCapacityLabel')}>
                <input
                  type="number"
                  value={fuelCapacityLiters}
                  onChange={(e) => setFuelCapacityLiters(Number(e.target.value))}
                  className={monoInputClass}
                  required
                />
              </Field>

              <Field label={t('customer.vehicles.form.statusLabel')}>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  className={inputClass}
                >
                  <option value="AKTİF" className="bg-surface-container-low text-on-surface">{t('customer.vehicles.statuses.AKTİF')}</option>
                  <option value="BAKIMDA" className="bg-surface-container-low text-on-surface">{t('customer.vehicles.statuses.BAKIMDA')}</option>
                  <option value="PASİF" className="bg-surface-container-low text-on-surface">{t('customer.vehicles.statuses.PASİF')}</option>
                  <option value="BLOKE" className="bg-surface-container-low text-on-surface">{t('customer.vehicles.form.statusBlockedOption')}</option>
                </select>
              </Field>
            </div>

            <FormActions onCancel={() => setEditingVehicle(null)} submitLabel={t('customer.vehicles.editModal.submit')} />
          </form>
        </Modal>
      )}

      {/* MODAL 3: PASİFE ALMA ONAYI — FLEET-1401: bu araç artık SİLİNMİYOR,
          PASİF'e alınıyor; geçmiş kayıtları (ikmal, bakım, atama) korunur ve
          "Düzenle" formundan durum tekrar AKTİF yapılarak geri alınabilir. */}
      {deletingVehicle && (
        <ConfirmDialog
          title={t('customer.vehicles.deactivateModal.title')}
          confirmLabel={t('customer.vehicles.deactivateModal.confirm')}
          onCancel={() => setDeletingVehicle(null)}
          onConfirm={handleConfirmDelete}
        >
          <Trans
            i18nKey="customer.vehicles.deactivateModal.description"
            values={{ plate: deletingVehicle.plate, brandModel: deletingVehicle.brandModel }}
            components={{ vehicle: <span className="font-bold text-on-surface" /> }}
          />
        </ConfirmDialog>
      )}

      {maintenanceVehicle && (
        <VehicleMaintenanceModal vehicle={maintenanceVehicle} onClose={() => setMaintenanceVehicle(null)} />
      )}

      {rfidCardVehicle && (
        <RfidCardStatusModal cardUid={rfidCardVehicle.rfidTag} entityLabel={rfidCardVehicle.plate} onClose={() => setRfidCardVehicle(null)} />
      )}

    </div>
  );
};
