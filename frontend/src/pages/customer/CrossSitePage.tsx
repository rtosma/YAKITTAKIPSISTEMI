import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';
import { ModuleDisabledNotice } from '../../components/ui/ModuleDisabledNotice';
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
    <div className="space-y-4">
      {/* Kompakt Üst Çubuk */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-base font-semibold text-on-surface tracking-tight">
          {t('customer.crossSite.title')}
        </h1>

        <button
          type="button"
          data-testid="crosssite-add-open"
          onClick={() => setIsModalOpen(true)}
          className="bg-primary text-on-primary-container hover:bg-primary-container font-medium px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-xs"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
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
