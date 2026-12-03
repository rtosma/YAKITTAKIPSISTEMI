import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext';
import { TankGauge } from '../../components/TankGauge';
import { Tank, StrappingUploadError } from '../../types';
import { EmptyState } from '../../components/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Field, FormActions, SiteSelect, inputClass, monoInputClass } from '../../components/ui/form';
import { Modal } from '../../components/ui/Modal';

export const TankStatusPage: React.FC = () => {
  const { t } = useTranslation();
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

  const filteredTanks = selectedSiteFilter === 'TÜMÜ'
    ? tanks
    : tanks.filter(tank => tank.siteName === selectedSiteFilter);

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
      <Field label={t('customer.tanks.form.siteLabel')}>
        <SiteSelect value={siteName} onChange={setSiteName} sites={availableSites} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label={t('customer.tanks.form.capacityLabel')}>
          <input
            type="number"
            value={capacityLiters}
            onChange={(e) => setCapacityLiters(Number(e.target.value))}
            className={monoInputClass}
            required
          />
        </Field>
        <Field label={t('customer.tanks.form.currentLevelLabel')}>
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
    <div className="space-y-8">

      {/* FE-801 AC: "Eski veri açıkça işaretlenmelidir." — canlı bağlantı
          kesikken (kopuk/yeniden bağlanıyor/sekme arka planda) aşağıdaki
          seviyelerin ARTIK CANLI OLARAK doğrulanamadığını açıkça söyler. */}
      {!isSocketConnected && (
        <div className="bg-[#93000a]/10 border border-[#93000a]/40 rounded-xl p-3.5 flex items-center gap-2.5 text-xs font-bold text-[#ffb4ab]">
          <span className="material-symbols-outlined text-lg">wifi_off</span>
          <span>{t('customer.tanks.staleDataBanner')}</span>
        </div>
      )}

      {/* SECTION 5.1 Sayfa Başlığı */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 bg-[#1c1b1b] border border-[#514532]/25 p-6 md:p-8 rounded-xl">
        <div className="space-y-1.5">
          <span className="text-xs font-mono font-bold text-[#ffdca1] uppercase tracking-widest block">
            {t('customer.tanks.eyebrow')}
          </span>
          <h1 className="text-2xl md:text-3xl font-black text-[#e5e2e1] uppercase tracking-tight">
            {t('customer.tanks.title')}
          </h1>
          <p className="text-sm text-[#d5c4ab]">
            {t('customer.tanks.subtitle')}
          </p>
        </div>

        {/* Action Buttons: "+ Yeni Tank Ekle" (Primary) & "Verileri Yenile" (Secondary/Ghost) */}
        <div className="flex items-center space-x-3 shrink-0">
          <button
            onClick={triggerTankRefresh}
            className="px-4 py-2.5 bg-[#20201f] hover:bg-[#2a2a2a] border border-[#514532]/30 text-[#e5e2e1] hover:text-[#ffdca1] rounded-md text-xs font-bold transition-colors flex items-center space-x-2 cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">refresh</span>
            <span>{t('customer.tanks.refreshButton')}</span>
          </button>

          <button
            onClick={handleOpenAddModal}
            className="px-5 py-2.5 bg-gradient-to-r from-[#ffb800] to-[#ff8a00] hover:from-[#ffdca1] hover:to-[#ffb77f] text-[#412d00] rounded-md text-xs font-black transition-all flex items-center space-x-2 shadow-sm cursor-pointer"
          >
            <span className="material-symbols-outlined text-base font-bold">add</span>
            <span>{t('customer.tanks.addButton')}</span>
          </button>
        </div>
      </div>

      {/* SECTION 5.2 Tank Kartı Grid'i (grid grid-cols-3 gap-8) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
        {filteredTanks.map((tank, idx) => (
          <TankGauge
            key={`${tank.id}-${tankRefreshKey}`}
            tank={tank}
            index={idx}
            variant="detailed"
            siteFilter={selectedSiteFilter}
            refreshKey={tankRefreshKey}
            onEdit={handleOpenEditModal}
            onDelete={(item) => setDeletingTank(item)}
            onUploadStrapping={openStrappingModal}
          />
        ))}

        {filteredTanks.length === 0 && (
          <div className="col-span-full">
            <EmptyState
              icon="oil_barrel"
              title={tanks.length === 0 ? t('customer.tanks.empty.noTanksTitle') : t('customer.tanks.empty.noMatchesTitle')}
              description={tanks.length === 0 ? t('customer.tanks.empty.noTanksDescription') : undefined}
              actionLabel={tanks.length === 0 ? t('customer.tanks.empty.addFirstAction') : undefined}
              onAction={tanks.length === 0 ? handleOpenAddModal : undefined}
              testId="tanks-empty"
            />
          </div>
        )}
      </div>

      {/* MODAL 1: ADD TANK */}
      {isAddModalOpen && (
        <Modal icon="database" title={t('customer.tanks.addModal.title')} onClose={() => setIsAddModalOpen(false)}>
          <form onSubmit={handleSaveAddTank} className="space-y-4">
            <Field label={t('customer.tanks.form.tankNameLabel')}>
              <input
                type="text"
                value={tankName}
                onChange={(e) => setTankName(e.target.value)}
                placeholder={t('customer.tanks.form.tankNamePlaceholder')}
                className={inputClass}
                required
              />
            </Field>

            {siteAndCapacityFields}

            <Field label={t('customer.tanks.form.fuelTypeLabel')}>
              <select
                value={fuelType}
                onChange={(e) => setFuelType(e.target.value as any)}
                className={inputClass}
              >
                <option value="Motorin (Euro Diesel)">{t('customer.tanks.fuelTypes.diesel')}</option>
                <option value="Benzin (95)">{t('customer.tanks.fuelTypes.gasoline')}</option>
              </select>
            </Field>

            <FormActions onCancel={() => setIsAddModalOpen(false)} submitLabel={t('customer.tanks.addModal.submit')} />
          </form>
        </Modal>
      )}

      {/* MODAL 2: EDIT TANK */}
      {editingTank && (
        <Modal icon="edit" title={t('customer.tanks.editModal.title')} onClose={() => setEditingTank(null)}>
          <form onSubmit={handleSaveEditTank} className="space-y-4">
            <Field label={t('customer.tanks.form.tankNameLabel')}>
              <input
                type="text"
                value={tankName}
                onChange={(e) => setTankName(e.target.value)}
                className={inputClass}
                required
              />
            </Field>

            {siteAndCapacityFields}

            <FormActions onCancel={() => setEditingTank(null)} submitLabel={t('customer.tanks.editModal.submit')} />
          </form>
        </Modal>
      )}

      {/* MODAL 3: CONFIRM DELETE TANK */}
      {deletingTank && (
        <ConfirmDialog
          title={t('customer.tanks.deleteModal.title')}
          confirmLabel={t('customer.tanks.deleteModal.confirm')}
          onCancel={() => setDeletingTank(null)}
          onConfirm={handleConfirmDelete}
        >
          <Trans
            i18nKey="customer.tanks.deleteModal.description"
            values={{ name: deletingTank.name }}
            components={{ name: <span className="font-bold text-[#e5e2e1]" /> }}
          />
        </ConfirmDialog>
      )}

      {/* MODAL 4: UPLOAD STRAPPING TABLE (FE-809) */}
      {strappingTank && (
        <Modal icon="upload_file" title={t('customer.tanks.strappingModal.title', { name: strappingTank.name })} onClose={() => setStrappingTank(null)} sizeClass="max-w-lg w-full space-y-4" testId="strapping-upload-modal">
          {strappingSuccess ? (
            <div className="space-y-4 text-center py-4">
              <span className="material-symbols-outlined text-4xl text-[#a1e8a2]">check_circle</span>
              <p className="text-sm text-[#e5e2e1] font-bold">{t('customer.tanks.strappingModal.successMessage')}</p>
              <button
                onClick={() => setStrappingTank(null)}
                className="px-5 py-2.5 bg-gradient-to-r from-[#ffb800] to-[#ff8a00] text-[#412d00] rounded-md text-xs font-black cursor-pointer"
              >
                {t('customer.tanks.strappingModal.close')}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-[10px] text-[#d5c4ab]/70 font-mono">
                {t('customer.tanks.strappingModal.formatHint')}
              </p>
              <input
                type="file"
                accept=".csv,text/csv"
                data-testid="strapping-file-input"
                onChange={handleFileSelect}
                className="w-full text-xs text-[#d5c4ab] file:mr-3 file:py-2 file:px-3 file:rounded-md file:border-0 file:bg-[#20201f] file:text-[#ffdca1] file:text-xs file:font-bold file:cursor-pointer cursor-pointer"
              />
              <textarea
                data-testid="strapping-csv-textarea"
                value={strappingCsv}
                onChange={(e) => setStrappingCsv(e.target.value)}
                placeholder={t('customer.tanks.strappingModal.csvPlaceholder')}
                rows={6}
                className={monoInputClass}
              />

              {strappingErrors && strappingErrors.length > 0 && (
                <div data-testid="strapping-error-report" className="bg-[#93000a]/10 border border-[#93000a]/40 rounded-md p-3 space-y-1.5 max-h-40 overflow-y-auto">
                  <p className="text-[11px] font-bold text-[#ffb4ab]">{t('customer.tanks.strappingModal.errorCount', { count: strappingErrors.length })}</p>
                  {strappingErrors.map((err, i) => (
                    <p key={i} className="text-[10px] text-[#ffb4ab] font-mono">
                      {err.row > 0 ? t('customer.tanks.strappingModal.rowErrorPrefix', { row: err.row }) : ''}{err.message}
                    </p>
                  ))}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setStrappingTank(null)}
                  className="px-4 py-2 bg-[#20201f] text-[#d5c4ab] rounded-md text-xs font-bold cursor-pointer"
                >
                  {t('customer.tanks.strappingModal.cancel')}
                </button>
                <button
                  type="button"
                  data-testid="strapping-upload-submit"
                  onClick={handleUploadStrapping}
                  disabled={isUploadingStrapping || !strappingCsv.trim()}
                  className="px-5 py-2 bg-gradient-to-r from-[#ffb800] to-[#ff8a00] text-[#412d00] rounded-md text-xs font-black cursor-pointer disabled:opacity-40"
                >
                  {isUploadingStrapping ? t('customer.tanks.strappingModal.uploading') : t('customer.tanks.strappingModal.upload')}
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}

    </div>
  );
};
