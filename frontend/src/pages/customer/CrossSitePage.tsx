import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ModuleDisabledNotice } from '../../components/ModuleDisabledNotice';
import { useApp } from '../../context/AppContext';
import { FuelQuotasCard } from './crossSite/FuelQuotasCard';
import { PermissionModal } from './crossSite/PermissionModal';
import { PermissionsTable } from './crossSite/PermissionsTable';
import { QuotaModal } from './crossSite/QuotaModal';
import { SettlementSummaryCard } from './crossSite/SettlementSummaryCard';
import { useQuotaForm } from './crossSite/useQuotaForm';

export const CrossSitePage: React.FC = () => {
  const { t } = useTranslation();
  const {
    crossSitePermissions, toggleCrossSiteStatus, vehicles, drivers, currentCompany, addCrossSitePermission, isManagerMode, currentUser, selectedSiteFilter,
    fuelQuotas, createFuelQuota, setFuelQuotaStatus, quotaBalances, fetchQuotaBalance,
    crossSiteSettlementSummary
  } = useApp();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedPlate, setSelectedPlate] = useState(vehicles[0]?.plate || '35 EGE 40');
  const [targetSite, setTargetSite] = useState(currentCompany.sites[0]?.name || 'Gebze Ana Şantiye');
  const [allowedLiters, setAllowedLiters] = useState<number>(300);

  const quotaForm = useQuotaForm({ vehicles, currentCompany, createFuelQuota });
  const { isQuotaModalOpen, setIsQuotaModalOpen } = quotaForm;

  // Her kota için bakiyeyi (kalan/kullanılan) bir kez çek — GET /quotas/:id/balance
  // zaten 5 sn sunucu tarafı cache'li, burada tekrar tekrar çağrılmıyor.
  useEffect(() => {
    fuelQuotas.forEach((q) => {
      if (!quotaBalances[q.id]) fetchQuotaBalance(q.id);
    });
  }, [fuelQuotas]);

  const visiblePermissions = isManagerMode
    ? crossSitePermissions
    : crossSitePermissions.filter(p => p.homeSite === (currentUser?.siteName || selectedSiteFilter) || p.targetSite === (currentUser?.siteName || selectedSiteFilter));

  const handleCreatePermission = (e: React.FormEvent) => {
    e.preventDefault();
    const veh = vehicles.find(v => v.plate === selectedPlate);
    const drvName = veh ? veh.assignedDriver : (drivers[0]?.name || 'Ahmet Yılmaz');
    const homeSite = veh ? veh.siteName : 'Orman Şantiyesi';

    const nextWeek = new Date();
    nextWeek.setDate(nextWeek.getDate() + 7);
    const expiryDate = nextWeek.toISOString().split('T')[0];

    addCrossSitePermission({
      vehiclePlate: selectedPlate,
      driverName: drvName,
      homeSite,
      targetSite,
      allowedLiters: Number(allowedLiters),
      expiryDate
    });

    setIsModalOpen(false);
  };

  // ARCH-106: modül kapalıysa (paket dışı) tablo yerine nedenini göster.
  if (currentCompany?.modules?.crossSiteAuth === false) {
    return <ModuleDisabledNotice moduleLabel={t('customer.crossSite.moduleLabel')} />;
  }

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl">
        <div>
          <span className="text-[10px] font-mono text-[#ffdca1] font-bold uppercase tracking-widest">
            {t('customer.crossSite.eyebrow')}
          </span>
          <h2 className="text-xl font-extrabold text-[#e5e2e1] uppercase mt-0.5">
            {t('customer.crossSite.title')}
          </h2>
          <p className="text-xs text-[#d5c4ab] mt-1">
            {t('customer.crossSite.subtitle')}
          </p>
        </div>

        <button
          data-testid="crosssite-add-open"
          onClick={() => setIsModalOpen(true)}
          className="bg-[#ffdca1] text-[#412d00] font-black px-4 py-2.5 rounded-xl text-xs flex items-center space-x-2 transition-all cursor-pointer shadow"
        >
          <span className="material-symbols-outlined text-lg">add_moderator</span>
          <span>{t('customer.crossSite.addPermissionBtn')}</span>
        </button>
      </div>

      {/* Permissions List Table */}
      <PermissionsTable visiblePermissions={visiblePermissions} toggleCrossSiteStatus={toggleCrossSiteStatus} />

      {/* FE-810 Kapsam: "Kota tanımı/kullanım göstergeleri." GENEL fuel_quotas
          (FUEL-402.1) — yukarıdaki çapraz şantiye izninden AYRI bir kavram:
          araç/şantiye bazlı dönemsel (günlük/haftalık/aylık/tek seferlik) kota. */}
      <FuelQuotasCard
        setIsQuotaModalOpen={setIsQuotaModalOpen}
        fuelQuotas={fuelQuotas}
        quotaBalances={quotaBalances}
        setFuelQuotaStatus={setFuelQuotaStatus}
      />

      {/* FE-810 Kapsam: "Mahsuplaşma özetine hızlı erişim (REP-715)." Tam bir
          rapor merkezi sayfası henüz YOK (hiçbir rapor görüntüleyici sayfa
          mevcut değil) — bu yüzden zaten var olan genel /reports/:reportId
          ucu (rep-715-mahsup) doğrudan burada, küçük bir özet olarak. */}
      <SettlementSummaryCard crossSiteSettlementSummary={crossSiteSettlementSummary} />

      {/* KOTA MODAL */}
      {isQuotaModalOpen && (
        <QuotaModal {...quotaForm} vehicles={vehicles} currentCompany={currentCompany} />
      )}

      {/* MODAL */}
      {isModalOpen && (
        <PermissionModal
          setIsModalOpen={setIsModalOpen}
          handleCreatePermission={handleCreatePermission}
          selectedPlate={selectedPlate}
          setSelectedPlate={setSelectedPlate}
          vehicles={vehicles}
          targetSite={targetSite}
          setTargetSite={setTargetSite}
          currentCompany={currentCompany}
          allowedLiters={allowedLiters}
          setAllowedLiters={setAllowedLiters}
        />
      )}

    </div>
  );
};
