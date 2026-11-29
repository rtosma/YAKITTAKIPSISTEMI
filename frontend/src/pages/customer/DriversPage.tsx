import React, { useState } from 'react';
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
    <div className="space-y-6">
      
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 bg-[#1c1b1b] border border-[#514532]/25 p-6 rounded-xl">
        <div className="space-y-1">
          <span className="text-xs font-mono font-bold text-[#ffdca1] uppercase tracking-widest block">
            PERSONEL KADROSU
          </span>
          <h1 className="text-2xl font-black text-[#e5e2e1] uppercase tracking-tight">
            ŞOFÖR YÖNETİMİ
          </h1>
          <p className="text-xs text-[#d5c4ab]">
            Şoför RFID kart atamaları, ehliyet sınıfları ve performans skor takibi.
          </p>
        </div>

        <button
          data-testid="driver-add-open"
          onClick={handleOpenAdd}
          className="px-5 py-3 bg-gradient-to-r from-[#ffb800] to-[#ff8a00] hover:from-[#ffdca1] hover:to-[#ffb77f] text-[#412d00] font-black rounded-md text-xs flex items-center space-x-2 transition-all cursor-pointer shadow-sm shrink-0"
        >
          <span className="material-symbols-outlined text-base">person_add</span>
          <span>+ Yeni Şoför Ekle</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="flex items-center justify-between gap-4 bg-[#1c1b1b] border border-[#514532]/25 p-4 rounded-xl">
        <div className="relative w-full sm:w-80">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Ad soyad, telefon veya plaka ara..."
            className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md pl-9 pr-3 py-2.5 focus:outline-none focus:border-[#ffdca1]"
          />
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#d5c4ab] text-sm">
            search
          </span>
        </div>

        <span className="text-xs font-mono text-[#ffdca1] font-bold">
          {filteredDrivers.length} Şoför Kayıtlı
        </span>
      </div>

      {/* Table */}
      <div className="bg-[#1c1b1b] border border-[#514532]/25 rounded-xl p-6 overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-[#514532]/30 text-[#d5c4ab] uppercase text-[10px] tracking-wider font-mono">
              <th className="py-3.5 px-4">Ad Soyad</th>
              <th className="py-3.5 px-4">Telefon</th>
              <th className="py-3.5 px-4">Bağlı Şantiye</th>
              <th className="py-3.5 px-4">Atanmış Araç</th>
              <th className="py-3.5 px-4">Ehliyet Sınıfı</th>
              <th className="py-3.5 px-4">RFID Kart ID</th>
              <th className="py-3.5 px-4">Performans Skoru</th>
              <th className="py-3.5 px-4">Durum</th>
              <th className="py-3.5 px-4 text-right">İşlemler</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#514532]/20 font-mono">
            {filteredDrivers.map(d => (
              <tr key={d.id} data-testid="driver-row" data-driver-name={d.name} className="hover:bg-[#20201f] transition-colors">
                <td className="py-3.5 px-4 font-bold text-[#e5e2e1]">{d.name}</td>
                <td className="py-3.5 px-4 text-[#d5c4ab]">{d.phone}</td>
                <td className="py-3.5 px-4 text-[#d5c4ab]">{d.siteName}</td>
                <td className="py-3.5 px-4 font-black text-[#ffdca1] text-sm">{d.assignedVehiclePlate}</td>
                <td className="py-3.5 px-4 text-[#d5c4ab]">{d.licenseType}</td>
                <td className="py-3.5 px-4 text-[#ffb77f]">
                  {d.rfidCardId}
                  {isCardBlocked(d.rfidCardId) && (
                    <span data-testid="rfid-card-blocked-badge" className="ml-2 text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#ffb4ab]/20 text-[#ffb4ab] border border-[#ffb4ab]/40 align-middle">
                      KART BLOKE
                    </span>
                  )}
                </td>
                <td className="py-3.5 px-4">
                  <span className="font-bold text-[#a1e8a2]">{d.performanceScore} / 100</span>
                </td>
                <td className="py-3.5 px-4">
                  <span className={`text-[10px] font-bold px-2.5 py-1 rounded border ${
                    d.status === 'SAHADA' || d.status === 'AKTİF'
                      ? 'bg-[#ffb800]/10 text-[#ffdca1] border-[#ffb800]/30'
                      : 'bg-[#ff8a00]/10 text-[#ffb77f] border-[#ff8a00]/30'
                  }`}>
                    {d.status}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-right">
                  <div className="flex items-center justify-end space-x-1">
                    <button
                      onClick={() => handleOpenEdit(d)}
                      title="Düzenle"
                      className="p-1.5 text-[#d5c4ab] hover:text-[#ffdca1] hover:bg-[#353535] rounded transition-colors cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-base">edit</span>
                    </button>
                    <button
                      data-testid="rfid-card-status-open"
                      onClick={() => setRfidCardDriver(d)}
                      title="RFID Kart Durumu"
                      className="p-1.5 text-[#d5c4ab] hover:text-[#ffb77f] hover:bg-[#353535] rounded transition-colors cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-base">contactless</span>
                    </button>
                    <button
                      onClick={() => setDeletingDriver(d)}
                      title="Sil"
                      className="p-1.5 text-[#d5c4ab] hover:text-[#ffb4ab] hover:bg-[#93000a]/30 rounded transition-colors cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-base">delete</span>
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
                  <option value="CE Sınıfı Ağır Vasıta">CE Sınıfı Ağır Vasıta</option>
                  <option value="C Sınıfı Kamyon">C Sınıfı Kamyon</option>
                  <option value="G Sınıfı İş Makinesi (Ekskavatör)">G Sınıfı (Ekskavatör)</option>
                  <option value="G Sınıfı İş Makinesi (Dozer)">G Sınıfı (Dozer)</option>
                  <option value="B Sınıfı Binek">B Sınıfı Binek</option>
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
                className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs font-mono rounded-md p-3 focus:outline-none focus:border-[#ffdca1]"
              >
                <option value="Yok">Yok / Atanmadı</option>
                {vehicles
                  .filter(v => isManagerMode || v.siteName === (currentUser?.siteName || siteName))
                  .map(v => (
                    <option key={v.id} value={v.plate} className="bg-[#1c1b1b]">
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
                  <option value="Yok">Yok</option>
                  {vehicles
                    .filter(v => isManagerMode || v.siteName === (currentUser?.siteName || siteName))
                    .map(v => (
                      <option key={v.id} value={v.plate} className="bg-[#1c1b1b]">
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
          <span className="font-bold text-[#e5e2e1]">{deletingDriver.name}</span> kaydı silinecektir.
        </ConfirmDialog>
      )}

      {rfidCardDriver && (
        <RfidCardStatusModal cardUid={rfidCardDriver.rfidCardId} entityLabel={rfidCardDriver.name} onClose={() => setRfidCardDriver(null)} />
      )}

    </div>
  );
};
