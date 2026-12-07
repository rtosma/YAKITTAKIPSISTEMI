import React, { useState } from 'react';
import { WifiOff, RefreshCw, Plus, CheckCircle2, LayoutGrid, List, Search, Upload, Edit3, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { TankGauge } from '../../components/TankGauge';
import { Tank, StrappingUploadError } from '../../types';
import { EmptyState } from '../../components/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Field, FormActions, SiteSelect, inputClass, monoInputClass } from '../../components/ui/form';
import { Modal } from '../../components/ui/Modal';
import { formatLiters, formatNumber } from '../../utils/format';

export const TankStatusPage: React.FC = () => {
  const { tanks, selectedSiteFilter, tankRefreshKey, triggerTankRefresh, addTank, updateTank, deleteTank, currentCompany, isManagerMode, currentUser, sites, isSocketConnected, uploadTankStrappingTable } = useApp();

  // FE-809 AC: "Strapping table yüklemesi hata raporuyla birlikte çalışmalıdır."
  const [strappingTank, setStrappingTank] = useState<Tank | null>(null);
  const [strappingCsv, setStrappingCsv] = useState('');
  const [strappingErrors, setStrappingErrors] = useState<StrappingUploadError[] | null>(null);
  const [strappingSuccess, setStrappingSuccess] = useState(false);
  const [isUploadingStrapping, setIsUploadingStrapping] = useState(false);

  const openStrappingModal = (tank: Tank) => {
    setStrappingTank(tank);
    setStrappingCsv('');
    setStrappingErrors(null);
    setStrappingSuccess(false);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setStrappingCsv(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleUploadStrapping = async () => {
    if (!strappingTank || !strappingCsv.trim()) return;
    setIsUploadingStrapping(true);
    setStrappingErrors(null);
    try {
      const errors = await uploadTankStrappingTable(strappingTank.id, strappingCsv);
      if (errors.length === 0) {
        setStrappingSuccess(true);
      } else {
        setStrappingErrors(errors);
      }
    } finally {
      setIsUploadingStrapping(false);
    }
  };

  const availableSites = Array.from(new Set([...sites, ...currentCompany.sites.map(s => s.name)])).filter(Boolean);

  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingTank, setEditingTank] = useState<Tank | null>(null);
  const [deletingTank, setDeletingTank] = useState<Tank | null>(null);

  // Form states
  const [tankName, setTankName] = useState('');
  const [siteName, setSiteName] = useState(availableSites[0] || 'Gebze Ana Şantiye');
  const [capacityLiters, setCapacityLiters] = useState(15000);
  const [currentLevelLiters, setCurrentLevelLiters] = useState(12000);
  const [fuelType, setFuelType] = useState<'Motorin (Euro Diesel)' | 'Benzin (95)'>('Motorin (Euro Diesel)');

  const [viewMode, setViewMode] = useState<'cards' | 'list'>('cards');
  const [searchTerm, setSearchTerm] = useState('');

  const filteredTanks = (selectedSiteFilter === 'TÜMÜ'
    ? tanks
    : tanks.filter(t => t.siteName === selectedSiteFilter)
  ).filter(t =>
    !searchTerm.trim() ||
    t.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    t.siteName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalCurrent = filteredTanks.reduce((acc, t) => acc + t.currentLevelLiters, 0);
  const totalCapacity = filteredTanks.reduce((acc, t) => acc + t.capacityLiters, 0);
  const totalPct = totalCapacity > 0 ? Math.round((totalCurrent / totalCapacity) * 100) : 0;

  const handleOpenAddModal = () => {
    setTankName('');
    setSiteName(!isManagerMode && currentUser?.siteName ? currentUser.siteName : (selectedSiteFilter === 'TÜMÜ' ? currentCompany.sites[0]?.name || 'Gebze Ana Şantiye' : selectedSiteFilter));
    setCapacityLiters(15000);
    setCurrentLevelLiters(12000);
    setFuelType('Motorin (Euro Diesel)');
    setIsAddModalOpen(true);
  };

  const handleSaveAddTank = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tankName.trim()) return;

    addTank({
      name: tankName,
      siteName,
      capacityLiters: Number(capacityLiters),
      currentLevelLiters: Number(currentLevelLiters),
      fuelType,
      temperatureC: 18.5,
      lastRefillDate: new Date().toISOString().split('T')[0],
      sensorId: `ESP32_TANK_0${tanks.length + 1}`,
      status: (currentLevelLiters / capacityLiters) < 0.2 ? 'KRİTİK' : (currentLevelLiters / capacityLiters) < 0.4 ? 'UYARI' : 'GÜVENLİ'
    });

    setIsAddModalOpen(false);
  };

  const handleOpenEditModal = (tank: Tank) => {
    setEditingTank(tank);
    setTankName(tank.name);
    setSiteName(tank.siteName);
    setCapacityLiters(tank.capacityLiters);
    setCurrentLevelLiters(tank.currentLevelLiters);
    setFuelType(tank.fuelType);
  };

  const handleSaveEditTank = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTank || !tankName.trim()) return;

    updateTank(editingTank.id, {
      name: tankName,
      siteName,
      capacityLiters: Number(capacityLiters),
      currentLevelLiters: Number(currentLevelLiters),
      fuelType
    });

    setEditingTank(null);
  };

  const handleConfirmDelete = () => {
    if (deletingTank) {
      deleteTank(deletingTank.id);
      setDeletingTank(null);
    }
  };

  // Ekle ve Düzenle formlarının ortak alanları.
  const siteAndCapacityFields = (
    <>
      <Field label="Bağlı Şantiye">
        <SiteSelect value={siteName} onChange={setSiteName} sites={availableSites} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Maksimum Kapasite (L)">
          <input
            type="number"
            value={capacityLiters}
            onChange={(e) => setCapacityLiters(Number(e.target.value))}
            className={monoInputClass}
            required
          />
        </Field>
        <Field label="Mevcut Seviye (L)">
          <input
            type="number"
            value={currentLevelLiters}
            onChange={(e) => setCurrentLevelLiters(Number(e.target.value))}
            className={monoInputClass}
            required
          />
        </Field>
      </div>
    </>
  );

  return (
    <div className="space-y-4">

      {/* FE-801 AC: "Eski veri açıkça işaretlenmelidir." */}
      {!isSocketConnected && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-red-600">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Canlı bağlantı kesik — tank seviyeleri güncel olmayabilir.</span>
        </div>
      )}

      {/* Kompakt Üst Araç Çubuğu (12.8 & 12.4 düzeni) */}
      <div className="bg-surface-container-low border border-outline-variant/15 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <h1 className="text-base font-black text-on-surface uppercase tracking-tight">
            Tank Durumu
          </h1>
          <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-md bg-surface-container text-on-surface-variant border border-outline-variant/15">
            {filteredTanks.length} Tank · {formatLiters(totalCurrent, 0)} / {formatLiters(totalCapacity, 0)} (%{totalPct})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tank ara..."
              className="w-40 sm:w-48 bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg pl-8 pr-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
            />
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none" />
          </div>

          {/* Kart / Liste Görünüm Geçişi */}
          <div className="flex items-center bg-surface-container-lowest border border-outline-variant/20 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              title="Kart Görünümü"
              aria-label="Kart Görünümü"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === 'cards' ? 'bg-primary-container text-on-primary-container' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              title="Liste Görünümü"
              aria-label="Liste Görünümü"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === 'list' ? 'bg-primary-container text-on-primary-container' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={triggerTankRefresh}
            title="Verileri Yenile"
            className="px-3 py-1.5 bg-surface-container hover:bg-surface-bright border border-outline-variant/20 text-on-surface rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Yenile</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAddModal}
            className="bg-primary-container text-on-primary-container hover:bg-primary font-bold px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Yeni Tank Ekle</span>
          </button>
        </div>
      </div>

      {/* Tank Kartları (12.8) veya Liste Tablosu (12.4) */}
      {filteredTanks.length === 0 ? (
        <EmptyState
          icon="oil_barrel"
          title={tanks.length === 0 ? 'Henüz tank eklenmedi.' : 'Filtreye uygun tank bulunamadı.'}
          description={tanks.length === 0 ? 'İlk tankınızı ekleyerek başlayın.' : undefined}
          actionLabel={tanks.length === 0 ? 'İlk Tankınızı Ekleyin' : undefined}
          onAction={tanks.length === 0 ? handleOpenAddModal : undefined}
          testId="tanks-empty"
        />
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTanks.map((tank, idx) => (
            <TankGauge
              key={`${tank.id}-${tankRefreshKey}`}
              tank={tank}
              index={idx}
              variant="detailed"
              siteFilter={selectedSiteFilter}
              refreshKey={tankRefreshKey}
              onEdit={handleOpenEditModal}
              onDelete={(t) => setDeletingTank(t)}
              onUploadStrapping={openStrappingModal}
            />
          ))}
        </div>
      ) : (
        <div className="bg-surface-container-low border border-outline-variant/15 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-surface-container-lowest/70 border-b border-outline-variant/15 text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                  <th className="py-2.5 px-4">Tank Adı</th>
                  <th className="py-2.5 px-4">Şantiye</th>
                  <th className="py-2.5 px-4">Yakıt Türü</th>
                  <th className="py-2.5 px-4 text-right">Mevcut (L)</th>
                  <th className="py-2.5 px-4 text-right">Kapasite (L)</th>
                  <th className="py-2.5 px-4 w-44">Doluluk</th>
                  <th className="py-2.5 px-4 text-right">Sıcaklık</th>
                  <th className="py-2.5 px-4 text-right">İşlemler</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/10 font-mono">
                {filteredTanks.map((tank) => {
                  const pct = tank.capacityLiters > 0
                    ? Math.min(100, Math.max(0, Math.round((tank.currentLevelLiters / tank.capacityLiters) * 100)))
                    : 0;
                  const isCritical = pct < 20;
                  const isWarning = pct >= 20 && pct < 40;
                  return (
                    <tr
                      key={tank.id}
                      data-testid="tank-card"
                      data-tank-name={tank.name}
                      className="hover:bg-surface-container/60 transition-colors"
                    >
                      <td className="py-2.5 px-4 font-sans font-bold text-on-surface">{tank.name}</td>
                      <td className="py-2.5 px-4 font-sans text-on-surface-variant">{tank.siteName}</td>
                      <td className="py-2.5 px-4 font-sans text-on-surface-variant">{tank.fuelType}</td>
                      <td className="py-2.5 px-4 text-right font-bold text-on-surface">{formatNumber(tank.currentLevelLiters, { digits: 0 })}</td>
                      <td className="py-2.5 px-4 text-right text-on-surface-variant">{formatNumber(tank.capacityLiters, { digits: 0 })}</td>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-5 bg-surface-container-lowest border border-outline-variant/20 rounded-full overflow-hidden relative">
                            <div
                              className={`h-full rounded-full ${isCritical ? 'bg-red-500' : isWarning ? 'bg-amber-500' : 'bg-primary-container'}`}
                              style={{ width: `${pct}%` }}
                            />
                            <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-on-surface">
                              %{pct}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right text-on-surface-variant">{tank.temperatureC}°C</td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openStrappingModal(tank)}
                            title="Daldırma Cetveli Yükle"
                            data-testid="tank-strapping-upload-open"
                            className="p-1.5 text-on-surface-variant hover:text-primary hover:bg-surface-container-high rounded-md cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(tank)}
                            title="Düzenle"
                            className="p-1.5 text-on-surface-variant hover:text-primary hover:bg-surface-container-high rounded-md cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingTank(tank)}
                            title="Sil"
                            className="p-1.5 text-on-surface-variant hover:text-red-500 hover:bg-red-500/10 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: ADD TANK */}
      {isAddModalOpen && (
        <Modal icon="database" title="Yeni Tank Ekle" onClose={() => setIsAddModalOpen(false)}>
          <form onSubmit={handleSaveAddTank} className="space-y-4">
            <Field label="Tank Adı">
              <input
                type="text"
                value={tankName}
                onChange={(e) => setTankName(e.target.value)}
                placeholder="örn. B Şantiyesi Tankı"
                className={inputClass}
                required
              />
            </Field>

            {siteAndCapacityFields}

            <Field label="Yakıt Türü">
              <select
                value={fuelType}
                onChange={(e) => setFuelType(e.target.value as any)}
                className={inputClass}
              >
                <option value="Motorin (Euro Diesel)" className="bg-surface-container-low text-on-surface">Motorin (Euro Diesel)</option>
                <option value="Benzin (95)" className="bg-surface-container-low text-on-surface">Benzin (95)</option>
              </select>
            </Field>

            <FormActions onCancel={() => setIsAddModalOpen(false)} submitLabel="Kaydet" />
          </form>
        </Modal>
      )}

      {/* MODAL 2: EDIT TANK */}
      {editingTank && (
        <Modal icon="edit" title="Tank Düzenle" onClose={() => setEditingTank(null)}>
          <form onSubmit={handleSaveEditTank} className="space-y-4">
            <Field label="Tank Adı">
              <input
                type="text"
                value={tankName}
                onChange={(e) => setTankName(e.target.value)}
                className={inputClass}
                required
              />
            </Field>

            {siteAndCapacityFields}

            <FormActions onCancel={() => setEditingTank(null)} submitLabel="Güncelle" />
          </form>
        </Modal>
      )}

      {/* MODAL 3: CONFIRM DELETE TANK */}
      {deletingTank && (
        <ConfirmDialog
          title="Tank Silinsin mi?"
          confirmLabel="Sil ve Kaldır"
          onCancel={() => setDeletingTank(null)}
          onConfirm={handleConfirmDelete}
        >
          <span className="font-bold text-on-surface">{deletingTank.name}</span> kaydı silinecektir. Bu işlem geri alınamaz.
        </ConfirmDialog>
      )}

      {/* MODAL 4: UPLOAD STRAPPING TABLE (FE-809) */}
      {strappingTank && (
        <Modal icon="upload_file" title={<>Daldırma Cetveli Yükle — {strappingTank.name}</>} onClose={() => setStrappingTank(null)} sizeClass="max-w-lg w-full space-y-4" testId="strapping-upload-modal">
          {strappingSuccess ? (
            <div className="space-y-4 text-center py-4">
              <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
              <p className="text-sm text-on-surface font-bold">Cetvel başarıyla kaydedildi.</p>
              <button
                onClick={() => setStrappingTank(null)}
                className="px-5 py-2.5 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all cursor-pointer"
              >
                Kapat
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-[10px] text-on-surface-variant/70 font-mono">
                Format: her satır "mm,litre" (veya ";" ile) — mm KESİN ARTAN, litre AZALMAYAN olmalı. İlk satır başlık olabilir, "#" ile başlayan satırlar yorum sayılır.
              </p>
              <input
                type="file"
                accept=".csv,text/csv"
                data-testid="strapping-file-input"
                onChange={handleFileSelect}
                className="w-full text-xs text-on-surface-variant file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-outline-variant/20 file:bg-surface-container-high file:text-primary file:text-xs file:font-bold file:cursor-pointer cursor-pointer"
              />
              <textarea
                data-testid="strapping-csv-textarea"
                value={strappingCsv}
                onChange={(e) => setStrappingCsv(e.target.value)}
                placeholder={'mm,litre\n0,0\n500,1250\n1000,2600\n...'}
                rows={6}
                className={monoInputClass}
              />

              {strappingErrors && strappingErrors.length > 0 && (
                <div data-testid="strapping-error-report" className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                  <p className="text-[11px] font-bold text-red-600">{strappingErrors.length} satırda hata bulundu:</p>
                  {strappingErrors.map((err, i) => (
                    <p key={i} className="text-[10px] text-red-600 font-mono">
                      {err.row > 0 ? `Satır ${err.row}: ` : ''}{err.message}
                    </p>
                  ))}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setStrappingTank(null)}
                  className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                >
                  İptal
                </button>
                <button
                  type="button"
                  data-testid="strapping-upload-submit"
                  onClick={handleUploadStrapping}
                  disabled={isUploadingStrapping || !strappingCsv.trim()}
                  className="px-5 py-2.5 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all cursor-pointer disabled:opacity-40"
                >
                  {isUploadingStrapping ? 'Yükleniyor...' : 'Yükle'}
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}

    </div>
  );
};
