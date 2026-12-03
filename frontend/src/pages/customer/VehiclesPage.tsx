import React, { useState } from 'react';
import { Plus, Search, Wrench, Pencil, Radio, Ban, AlertCircle } from 'lucide-react';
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
  const { vehicles, selectedSiteFilter, addVehicle, updateVehicle, deleteVehicle, currentCompany, drivers, sites, rfidDenylist } = useApp();

  const availableSites = Array.from(new Set([...sites, ...currentCompany.sites.map(s => s.name)])).filter(Boolean);

  const [searchTerm, setSearchTerm] = useState('');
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
    .filter(v => 
      v.plate.toLowerCase().includes(searchTerm.toLowerCase()) || 
      v.brandModel.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.assignedDriver.toLowerCase().includes(searchTerm.toLowerCase())
    );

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
      setPlateError('Geçersiz plaka/tanım kodu formatı! (Örn: 34 CTP 82 ya da plakasız iş makineleri için EKS-04)');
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
      setPlateError('Geçersiz plaka/tanım kodu formatı! (Örn: 34 CTP 82 ya da plakasız iş makineleri için EKS-04)');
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
    <div className="space-y-8">

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-black font-mono text-primary uppercase tracking-[0.2em] block mb-1">
            FİLO SİSTEMİ
          </span>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase">
            ARAÇ YÖNETİMİ
          </h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">
              Şantiye araç tanımı, RFID pasif tag eşleşmeleri ve yakıt depo kapasiteleri.
            </p>
          </div>
        </div>

        <button
          data-testid="vehicle-add-open"
          onClick={handleOpenAdd}
          className="bg-primary-container text-on-primary-container hover:bg-primary font-black px-5 py-3 rounded-lg text-xs uppercase tracking-widest flex items-center gap-2 transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>+ Yeni Araç Ekle</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface-container-low border border-outline-variant/10 p-4 rounded-xl">
        <div className="relative w-full sm:w-80">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Plaka, marka veya şoför ara..."
            className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg pl-9 pr-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all placeholder:text-on-surface-variant/50"
          />
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
        </div>

        <span className="text-xs font-mono text-primary font-black uppercase tracking-wider">
          {filteredVehicles.length} Araç Kayıtlı
        </span>
      </div>

      {/* Table */}
      <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface-container-lowest/60 border-b border-outline-variant/10 text-[10px] font-black uppercase tracking-widest text-on-surface-variant font-mono">
                <th className="py-3.5 px-4">Plaka</th>
                <th className="py-3.5 px-4">Marka & Model</th>
                <th className="py-3.5 px-4">Tipi</th>
                <th className="py-3.5 px-4">Bağlı Şantiye</th>
                <th className="py-3.5 px-4">Sorumlu Şoför</th>
                <th className="py-3.5 px-4">RFID Tag</th>
                <th className="py-3.5 px-4">Depo Hacmi</th>
                <th className="py-3.5 px-4">Durum</th>
                <th className="py-3.5 px-4 text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10 font-mono">
              {filteredVehicles.map(v => (
                <tr key={v.id} data-testid="vehicle-row" data-plate={v.plate} data-vehicle-status={v.status} className="hover:bg-surface-container/50 transition-colors">
                  <td className="py-3.5 px-4 font-black text-primary text-sm">{v.plate}</td>
                  <td className="py-3.5 px-4 text-on-surface font-bold">{v.brandModel}</td>
                  <td className="py-3.5 px-4 text-on-surface-variant">{v.type}</td>
                  <td className="py-3.5 px-4 text-on-surface-variant">{v.siteName}</td>
                  <td className="py-3.5 px-4 text-on-surface">{v.assignedDriver}</td>
                  <td className="py-3.5 px-4 text-secondary">
                    {v.rfidTag}
                    {isCardBlocked(v.rfidTag) && (
                      <span data-testid="rfid-card-blocked-badge" className="ml-2 text-[9px] font-black px-1.5 py-0.5 rounded bg-red-500/10 text-red-600 border border-red-500/20 align-middle">
                        KART BLOKE
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-on-surface font-bold">{v.fuelCapacityLiters} Litre</td>
                  <td className="py-3.5 px-4">
                    <span className={`text-[10px] font-black px-2.5 py-1 rounded border ${
                      v.status === 'AKTİF'
                        ? 'bg-primary-container/10 text-primary border-primary/20'
                        : v.status === 'BLOKE'
                        ? 'bg-red-500/10 text-red-600 border-red-500/20'
                        : 'bg-amber-500/10 text-secondary border-amber-500/20'
                    }`}>
                      {v.status}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => setMaintenanceVehicle(v)}
                        title="Bakım Geçmişi"
                        className="p-1.5 text-on-surface-variant hover:text-emerald-700 hover:bg-surface-container-highest rounded-lg transition-colors cursor-pointer"
                      >
                        <Wrench className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleOpenEdit(v)}
                        title="Düzenle"
                        className="p-1.5 text-on-surface-variant hover:text-primary hover:bg-surface-container-highest rounded-lg transition-colors cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        data-testid="rfid-card-status-open"
                        onClick={() => setRfidCardVehicle(v)}
                        title="RFID Kart Durumu"
                        className="p-1.5 text-on-surface-variant hover:text-secondary hover:bg-surface-container-highest rounded-lg transition-colors cursor-pointer"
                      >
                        <Radio className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeletingVehicle(v)}
                        title="Pasife Al"
                        className="p-1.5 text-on-surface-variant hover:text-red-600 hover:bg-red-500/20 rounded-lg transition-colors cursor-pointer"
                      >
                        <Ban className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {filteredVehicles.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-6">
                    <EmptyState
                      icon="local_shipping"
                      title={vehicles.length === 0 ? 'Henüz araç eklenmedi.' : 'Filtre kriterlerine uygun araç bulunamadı.'}
                      description={vehicles.length === 0 ? 'İlk aracınızı ekleyerek başlayın.' : undefined}
                      actionLabel={vehicles.length === 0 ? 'İlk Aracınızı Ekleyin' : undefined}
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
        <Modal icon="local_shipping" title="Yeni Araç Tanımla" onClose={() => setIsAddOpen(false)}>
          <form onSubmit={handleSaveAdd} className="space-y-4">
            <Field label="Araç Plakası">
              <input
                type="text"
                value={plate}
                onChange={(e) => {
                  setPlate(e.target.value);
                  if (plateError) setPlateError('');
                }}
                data-testid="vehicle-plate-input"
                placeholder="örn. 34 CTP 99 ya da EKS-04"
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

            <Field label="Marka & Model">
              <input
                type="text"
                value={brandModel}
                onChange={(e) => setBrandModel(e.target.value)}
                data-testid="vehicle-brand-input"
                placeholder="örn. Volvo FMX 460 Damperli"
                className={inputClass}
                required
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Araç Tipi">
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as any)}
                  className={inputClass}
                >
                  <option value="Kamyon" className="bg-surface-container-low text-on-surface">Kamyon</option>
                  <option value="Ekskavatör" className="bg-surface-container-low text-on-surface">Ekskavatör</option>
                  <option value="Dozer" className="bg-surface-container-low text-on-surface">Dozer</option>
                  <option value="Silindir" className="bg-surface-container-low text-on-surface">Silindir</option>
                  <option value="Beton Mikseri" className="bg-surface-container-low text-on-surface">Beton Mikseri</option>
                  <option value="Binek Hizmet" className="bg-surface-container-low text-on-surface">Binek Hizmet</option>
                </select>
              </Field>

              <Field label="Bağlı Şantiye">
                <SiteSelect testId="vehicle-site-select" value={siteName} onChange={setSiteName} sites={availableSites} />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Depo Hacmi (Litre)">
                <input
                  type="number"
                  value={fuelCapacityLiters}
                  onChange={(e) => setFuelCapacityLiters(Number(e.target.value))}
                  className={monoInputClass}
                  required
                />
              </Field>

              <Field label="Sorumlu Şoför">
                <select
                  data-testid="vehicle-driver-select"
                  value={assignedDriver}
                  onChange={(e) => setAssignedDriver(e.target.value)}
                  className={inputClass}
                >
                  <option value="Atanmadı" className="bg-surface-container-low text-on-surface">Atanmadı</option>
                  {drivers.map(d => (
                    <option key={d.id} value={d.name} className="bg-surface-container-low text-on-surface">
                      {d.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <FormActions testId="vehicle-save" onCancel={() => setIsAddOpen(false)} submitLabel="Aracı Kaydet" />
          </form>
        </Modal>
      )}

      {/* MODAL 2: EDIT VEHICLE */}
      {editingVehicle && (
        <Modal icon="edit" title="Araç Bilgilerini Düzenle" onClose={() => setEditingVehicle(null)}>
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <Field label="Araç Plakası">
              <input
                type="text"
                value={plate}
                onChange={(e) => setPlate(e.target.value)}
                className={monoInputClass}
                required
              />
            </Field>

            <Field label="Marka & Model">
              <input
                type="text"
                value={brandModel}
                onChange={(e) => setBrandModel(e.target.value)}
                className={inputClass}
                required
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Bağlı Şantiye">
                <SiteSelect value={siteName} onChange={setSiteName} sites={availableSites} />
              </Field>

              <Field label="Sorumlu Şoför">
                <select
                  value={assignedDriver}
                  onChange={(e) => setAssignedDriver(e.target.value)}
                  className={inputClass}
                >
                  <option value="Atanmadı" className="bg-surface-container-low text-on-surface">Atanmadı</option>
                  {drivers.map(d => (
                    <option key={d.id} value={d.name} className="bg-surface-container-low text-on-surface">
                      {d.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Depo Hacmi (Litre)">
                <input
                  type="number"
                  value={fuelCapacityLiters}
                  onChange={(e) => setFuelCapacityLiters(Number(e.target.value))}
                  className={monoInputClass}
                  required
                />
              </Field>

              <Field label="Durum">
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  className={inputClass}
                >
                  <option value="AKTİF" className="bg-surface-container-low text-on-surface">AKTİF</option>
                  <option value="BAKIMDA" className="bg-surface-container-low text-on-surface">BAKIMDA</option>
                  <option value="PASİF" className="bg-surface-container-low text-on-surface">PASİF</option>
                  <option value="BLOKE" className="bg-surface-container-low text-on-surface">BLOKE (yakıt alımı bloke)</option>
                </select>
              </Field>
            </div>

            <FormActions onCancel={() => setEditingVehicle(null)} submitLabel="Güncelle" />
          </form>
        </Modal>
      )}

      {/* MODAL 3: PASİFE ALMA ONAYI — FLEET-1401: bu araç artık SİLİNMİYOR,
          PASİF'e alınıyor; geçmiş kayıtları (ikmal, bakım, atama) korunur ve
          "Düzenle" formundan durum tekrar AKTİF yapılarak geri alınabilir. */}
      {deletingVehicle && (
        <ConfirmDialog
          title="Bu Aracı Pasife Almak İstediğinize Emin Misiniz?"
          confirmLabel="Pasife Al"
          onCancel={() => setDeletingVehicle(null)}
          onConfirm={handleConfirmDelete}
        >
          <span className="font-bold text-on-surface">{deletingVehicle.plate} ({deletingVehicle.brandModel})</span> artık yakıt alamayacak.
          Kayıt SİLİNMEZ — geçmiş ikmal/bakım/atama bilgileri korunur ve istendiğinde "Düzenle" ile tekrar aktif hale getirilebilir.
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
