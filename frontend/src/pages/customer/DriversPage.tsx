import React, { useState } from 'react';
import { UserPlus, Search, Pencil, Radio, Trash2, Columns3 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Driver } from '../../types';
import { RfidCardStatusModal } from '../../components/RfidCardStatusModal';
import { EmptyState } from '../../components/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Field, FormActions, SiteSelect, inputClass, monoInputClass } from '../../components/ui/form';
import { Modal } from '../../components/ui/Modal';

export const DriversPage: React.FC = () => {
  const { drivers, selectedSiteFilter, addDriver, updateDriver, deleteDriver, currentCompany, vehicles, isManagerMode, currentUser, sites, rfidDenylist } = useApp();

  const availableSites = Array.from(new Set([...sites, ...currentCompany.sites.map(s => s.name)])).filter(Boolean);

  const [searchTerm, setSearchTerm] = useState('');
  const [colsOpen, setColsOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState({ license: false, rfid: true, score: false });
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

  const colSpan = 6 + (visibleCols.license ? 1 : 0) + (visibleCols.rfid ? 1 : 0) + (visibleCols.score ? 1 : 0);

  return (
    <div className="space-y-3">

      {/* Tek Satır Araç Çubuğu (12.7 Kullanıcılar Ekranı düzeni) */}
      <div className="bg-surface-container-low border border-outline-variant/15 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <h1 className="text-base font-black text-on-surface uppercase tracking-tight">
            Şoför Yönetimi
          </h1>
          <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-md bg-surface-container text-on-surface-variant border border-outline-variant/15">
            {filteredDrivers.length} Şoför
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Ad soyad, telefon veya plaka ara..."
              className="w-48 sm:w-56 bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg pl-8 pr-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
            />
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none" />
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setColsOpen((v) => !v)}
              className="px-2.5 py-1.5 bg-surface-container hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Sütunlar</span>
            </button>
            {colsOpen && (
              <div className="absolute right-0 mt-1 w-44 bg-surface-container-low border border-outline-variant/20 rounded-lg shadow-lg p-2 z-20 space-y-1 text-xs">
                {([
                  ['rfid', 'RFID Kart'],
                  ['license', 'Ehliyet Sınıfı'],
                  ['score', 'Performans Skoru'],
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
            className="bg-primary-container text-on-primary-container hover:bg-primary font-bold px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Yeni Şoför Ekle</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-surface-container-low border border-outline-variant/15 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface-container-lowest/70 border-b border-outline-variant/15 text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                <th className="py-2.5 px-3.5">Ad Soyad</th>
                <th className="py-2.5 px-3.5">Telefon</th>
                <th className="py-2.5 px-3.5">Şantiye</th>
                <th className="py-2.5 px-3.5">Araç</th>
                {visibleCols.license && <th className="py-2.5 px-3.5">Ehliyet</th>}
                {visibleCols.rfid && <th className="py-2.5 px-3.5">RFID Kart</th>}
                {visibleCols.score && <th className="py-2.5 px-3.5 text-right">Performans</th>}
                <th className="py-2.5 px-3.5">Durum</th>
                <th className="py-2.5 px-3.5 text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10">
              {filteredDrivers.map(d => (
                <tr key={d.id} data-testid="driver-row" data-driver-name={d.name} className="hover:bg-surface-container/60 transition-colors">
                  <td className="py-2.5 px-3.5 font-semibold text-on-surface">{d.name}</td>
                  <td className="py-2.5 px-3.5 font-mono text-on-surface-variant whitespace-nowrap">{d.phone}</td>
                  <td className="py-2.5 px-3.5 text-on-surface-variant">{d.siteName}</td>
                  <td className="py-2.5 px-3.5 font-mono font-bold text-primary whitespace-nowrap">{d.assignedVehiclePlate}</td>
                  {visibleCols.license && <td className="py-2.5 px-3.5 text-on-surface-variant">{d.licenseType}</td>}
                  {visibleCols.rfid && (
                    <td className="py-2.5 px-3.5 font-mono text-secondary whitespace-nowrap">
                      {d.rfidCardId}
                      {isCardBlocked(d.rfidCardId) && (
                        <span data-testid="rfid-card-blocked-badge" className="ml-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-red-500/10 text-red-600 border border-red-500/20 align-middle">
                          BLOKE
                        </span>
                      )}
                    </td>
                  )}
                  {visibleCols.score && (
                    <td className="py-2.5 px-3.5 font-mono text-right font-bold text-emerald-700">{d.performanceScore}/100</td>
                  )}
                  <td className="py-2.5 px-3.5">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                      d.status === 'SAHADA' || d.status === 'AKTİF'
                        ? 'bg-primary-container/10 text-primary border-primary/20'
                        : 'bg-amber-500/10 text-secondary border-amber-500/20'
                    }`}>
                      {d.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3.5 text-right">
                    <div className="flex items-center justify-end gap-0.5">
                      <button
                        onClick={() => handleOpenEdit(d)}
                        title="Düzenle"
                        className="p-1.5 text-on-surface-variant hover:text-primary hover:bg-surface-container-high rounded-md transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        data-testid="rfid-card-status-open"
                        onClick={() => setRfidCardDriver(d)}
                        title="RFID Kart Durumu"
                        className="p-1.5 text-on-surface-variant hover:text-secondary hover:bg-surface-container-high rounded-md transition-colors cursor-pointer"
                      >
                        <Radio className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setDeletingDriver(d)}
                        title="Sil"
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
                      title={drivers.length === 0 ? 'Henüz şoför eklenmedi.' : 'Filtre kriterlerine uygun şoför bulunamadı.'}
                      description={drivers.length === 0 ? 'İlk şoförünüzü ekleyerek başlayın.' : undefined}
                      actionLabel={drivers.length === 0 ? 'İlk Şoförünüzü Ekleyin' : undefined}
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
        <Modal icon="badge" title="Yeni Şoför Tanımla" onClose={() => setIsAddOpen(false)}>
          <form onSubmit={handleSaveAdd} className="space-y-4">
            <Field label="Ad Soyad">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                data-testid="driver-name-input"
                placeholder="örn. Mustafa Demir"
                className={inputClass}
                required
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Telefon No">
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  data-testid="driver-phone-input"
                  placeholder="0532 000 00 00"
                  className={monoInputClass}
                />
              </Field>
              <Field label="TC Kimlik No">
                <input
                  type="text"
                  value={tcNo}
                  onChange={(e) => setTcNo(e.target.value)}
                  data-testid="driver-tc-input"
                  placeholder="11 haneli TC"
                  className={monoInputClass}
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Ehliyet Sınıfı">
                <select
                  value={licenseType}
                  onChange={(e) => setLicenseType(e.target.value)}
                  className={inputClass}
                >
                  <option value="CE Sınıfı Ağır Vasıta" className="bg-surface-container-low text-on-surface">CE Sınıfı Ağır Vasıta</option>
                  <option value="C Sınıfı Kamyon" className="bg-surface-container-low text-on-surface">C Sınıfı Kamyon</option>
                  <option value="G Sınıfı İş Makinesi (Ekskavatör)" className="bg-surface-container-low text-on-surface">G Sınıfı (Ekskavatör)</option>
                  <option value="G Sınıfı İş Makinesi (Dozer)" className="bg-surface-container-low text-on-surface">G Sınıfı (Dozer)</option>
                  <option value="B Sınıfı Binek" className="bg-surface-container-low text-on-surface">B Sınıfı Binek</option>
                </select>
              </Field>

              <Field label="Bağlı Şantiye">
                <SiteSelect testId="driver-site-select" value={siteName} onChange={setSiteName} sites={availableSites} />
              </Field>
            </div>

            <Field label="Atanmış Araç Plakası">
              <select
                data-testid="driver-vehicle-select"
                value={assignedVehiclePlate}
                onChange={(e) => setAssignedVehiclePlate(e.target.value)}
                className={monoInputClass}
              >
                <option value="Yok" className="bg-surface-container-low text-on-surface">Yok / Atanmadı</option>
                {vehicles
                  .filter(v => isManagerMode || v.siteName === (currentUser?.siteName || siteName))
                  .map(v => (
                    <option key={v.id} value={v.plate} className="bg-surface-container-low text-on-surface">
                      {v.plate} ({v.brandModel})
                    </option>
                  ))}
              </select>
            </Field>

            <FormActions testId="driver-save" onCancel={() => setIsAddOpen(false)} submitLabel="Şoförü Kaydet" />
          </form>
        </Modal>
      )}

      {/* MODAL 2: EDIT DRIVER */}
      {editingDriver && (
        <Modal icon="edit" title="Şoför Bilgilerini Düzenle" onClose={() => setEditingDriver(null)}>
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <Field label="Ad Soyad">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
                required
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Telefon">
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={monoInputClass}
                />
              </Field>
              <Field label="Ehliyet Sınıfı">
                <input
                  type="text"
                  value={licenseType}
                  onChange={(e) => setLicenseType(e.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Bağlı Şantiye">
                <SiteSelect value={siteName} onChange={setSiteName} sites={availableSites} />
              </Field>

              <Field label="Atanmış Araç">
                <select
                  value={assignedVehiclePlate}
                  onChange={(e) => setAssignedVehiclePlate(e.target.value)}
                  className={monoInputClass}
                >
                  <option value="Yok" className="bg-surface-container-low text-on-surface">Yok</option>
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

            <FormActions onCancel={() => setEditingDriver(null)} submitLabel="Güncelle" />
          </form>
        </Modal>
      )}

      {/* MODAL 3: DELETE CONFIRMATION */}
      {deletingDriver && (
        <ConfirmDialog
          title="Şoför Silinsin mi?"
          confirmLabel="Sil ve Kaldır"
          onCancel={() => setDeletingDriver(null)}
          onConfirm={handleConfirmDelete}
          warning={deletingDriver.assignedVehiclePlate !== 'Yok' && (
            <>⚠️ Uyarı: Bu şoför <span className="font-bold">{deletingDriver.assignedVehiclePlate}</span> plakalı araca tanımlıdır. Silindikten sonra araç şoförsüz kalacaktır.</>
          )}
        >
          <span className="font-bold text-on-surface">{deletingDriver.name}</span> kaydı silinecektir.
        </ConfirmDialog>
      )}

      {rfidCardDriver && (
        <RfidCardStatusModal cardUid={rfidCardDriver.rfidCardId} entityLabel={rfidCardDriver.name} onClose={() => setRfidCardDriver(null)} />
      )}

    </div>
  );
};
