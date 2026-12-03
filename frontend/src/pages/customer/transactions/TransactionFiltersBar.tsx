import React, { Dispatch, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { AlignJustify, FilterX, List, Lock, Search } from 'lucide-react';
import { CurrentUser } from '../../../context/appContextTypes';
import { Company, Driver, Tank } from '../../../types';
import { UseTransactionFiltersState } from './useTransactionFilters';

interface TransactionFiltersBarProps extends UseTransactionFiltersState {
  isManagerMode: boolean;
  currentCompany: Company;
  currentUser: CurrentUser;
  selectedSiteFilter: string;
  drivers: Driver[];
  tanks: Tank[];
  totalCount: number;
  isFetching: boolean;
  setIsCompactDensity: Dispatch<SetStateAction<boolean>>;
  isCompactDensity: boolean;
}

export const TransactionFiltersBar: React.FC<TransactionFiltersBarProps> = ({
  startDate,
  setStartDate,
  setCurrentPage,
  endDate,
  setEndDate,
  isManagerMode,
  siteFilter,
  setSiteFilter,
  currentCompany,
  currentUser,
  selectedSiteFilter,
  vehicleFilter,
  setVehicleFilter,
  driverFilter,
  setDriverFilter,
  drivers,
  tankFilter,
  setTankFilter,
  tanks,
  pumpStatusFilter,
  setPumpStatusFilter,
  selectedType,
  setSelectedType,
  searchTerm,
  setSearchTerm,
  totalCount,
  isFetching,
  setIsCompactDensity,
  isCompactDensity,
  handleClearFilters
}) => {
  const { t } = useTranslation();

  return (
    <div className="bg-surface-container-low border border-outline-variant/10 p-5 rounded-xl space-y-4">

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        {/* Başlangıç Tarihi */}
        <div>
          <label className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block mb-1.5">
            {t('customer.transactions.filters.startDate')}
          </label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => { setStartDate(e.target.value); setCurrentPage(1); }}
            className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs font-mono rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
          />
        </div>

        {/* Bitiş Tarihi */}
        <div>
          <label className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block mb-1.5">
            {t('customer.transactions.filters.endDate')}
          </label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => { setEndDate(e.target.value); setCurrentPage(1); }}
            className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs font-mono rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
          />
        </div>

        {/* Şantiye Dropdown */}
        <div>
          <label className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block mb-1.5">
            {t('customer.transactions.filters.siteLabel')}
          </label>
          {isManagerMode ? (
            <select
              value={siteFilter}
              onChange={(e) => { setSiteFilter(e.target.value); setCurrentPage(1); }}
              className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
            >
              <option value="TÜMÜ" className="bg-surface-container-low text-on-surface">{t('customer.transactions.filters.allSites')}</option>
              {currentCompany.sites.map(s => (
                <option key={s.id} value={s.name} className="bg-surface-container-low text-on-surface">
                  {s.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="w-full bg-surface-container-lowest border border-primary/30 text-primary text-xs rounded-lg p-2.5 font-bold flex items-center gap-1.5 select-none">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>{currentUser?.siteName || selectedSiteFilter}</span>
            </div>
          )}
        </div>

        {/* FE-812 Kapsam: "araç" — önceden yalnızca serbest metin Arama'nın dolaylı kapsamındaydı */}
        <div>
          <label className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block mb-1.5">
            {t('customer.transactions.filters.vehiclePlateLabel')}
          </label>
          <input
            type="text"
            data-testid="filter-vehicle"
            value={vehicleFilter}
            onChange={(e) => { setVehicleFilter(e.target.value); setCurrentPage(1); }}
            placeholder={t('customer.transactions.filters.vehiclePlatePlaceholder')}
            className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs font-mono rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
          />
        </div>

        {/* Şoför Dropdown */}
        <div>
          <label className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block mb-1.5">
            {t('customer.transactions.filters.driverLabel')}
          </label>
          <select
            value={driverFilter}
            onChange={(e) => { setDriverFilter(e.target.value); setCurrentPage(1); }}
            className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
          >
            <option value="TÜMÜ" className="bg-surface-container-low text-on-surface">{t('customer.transactions.filters.allDrivers')}</option>
            {drivers.map(d => (
              <option key={d.id} value={d.name} className="bg-surface-container-low text-on-surface">
                {d.name}
              </option>
            ))}
          </select>
        </div>

        {/* FE-812 Kapsam: "tank" */}
        <div>
          <label className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block mb-1.5">
            {t('customer.transactions.filters.tankLabel')}
          </label>
          <select
            data-testid="filter-tank"
            value={tankFilter}
            onChange={(e) => { setTankFilter(e.target.value); setCurrentPage(1); }}
            className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
          >
            <option value="TÜMÜ" className="bg-surface-container-low text-on-surface">{t('customer.transactions.filters.allTanks')}</option>
            {tanks.map(tank => (
              <option key={tank.id} value={tank.name} className="bg-surface-container-low text-on-surface">
                {tank.name}
              </option>
            ))}
          </select>
        </div>

        {/* Pompa Durumu Dropdown */}
        <div>
          <label className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block mb-1.5">
            {t('customer.transactions.filters.pumpStatusLabel')}
          </label>
          <select
            value={pumpStatusFilter}
            onChange={(e) => { setPumpStatusFilter(e.target.value); setCurrentPage(1); }}
            className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
          >
            <option value="TÜMÜ" className="bg-surface-container-low text-on-surface">{t('customer.transactions.filters.all')}</option>
            <option value="TAMAMLANDI" className="bg-surface-container-low text-on-surface">{t('customer.transactions.filters.pumpStatusCompleted')}</option>
            <option value="DURDURULDU" className="bg-surface-container-low text-on-surface">{t('customer.transactions.filters.pumpStatusStopped')}</option>
            <option value="ANOMALİ" className="bg-surface-container-low text-on-surface">{t('customer.transactions.filters.pumpStatusAnomaly')}</option>
          </select>
        </div>

        {/* FE-812: "yetki tipi" — state/URL zaten vardı, bu seçim kutusu HİÇ yoktu (ölü alan) */}
        <div>
          <label className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block mb-1.5">
            {t('customer.transactions.filters.authTypeLabel')}
          </label>
          <select
            data-testid="filter-type"
            value={selectedType}
            onChange={(e) => { setSelectedType(e.target.value); setCurrentPage(1); }}
            className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
          >
            <option value="TÜMÜ" className="bg-surface-container-low text-on-surface">{t('customer.transactions.filters.all')}</option>
            <option value="Otomatik" className="bg-surface-container-low text-on-surface">{t('customer.transactions.filters.typeAuto')}</option>
            <option value="Manuel" className="bg-surface-container-low text-on-surface">{t('customer.transactions.filters.typeManual')}</option>
            <option value="Çapraz Şantiye" className="bg-surface-container-low text-on-surface">{t('customer.transactions.filters.typeCrossSite')}</option>
            <option value="Çevrimdışı Senkron" className="bg-surface-container-low text-on-surface">{t('customer.transactions.filters.typeOfflineSync')}</option>
          </select>
        </div>

        {/* Arama Input (Plaka / Şoför / Tank serbest metin) */}
        <div>
          <label className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block mb-1.5">
            {t('customer.transactions.filters.searchLabel')}
          </label>
          <div className="relative">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              placeholder={t('customer.transactions.filters.searchPlaceholder')}
              className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg pl-8 pr-2.5 py-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
            />
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Filter Bottom Bar: Results counter & Clear ghost button */}
      <div className="flex items-center justify-between pt-3 border-t border-outline-variant/10 text-xs font-mono">
        <span className="text-primary font-bold flex items-center gap-2">
          {t('customer.transactions.filters.resultsFound', { count: totalCount })}
          {isFetching && (
            <span className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" title={t('customer.transactions.filters.updating')} />
          )}
        </span>

        <div className="flex items-center gap-2">
          {/* FE-812 Kapsam: "yoğunluk seçenekleri" — sunucuya gitmeyen, salt görüntüleme tercihi */}
          <button
            data-testid="density-toggle"
            onClick={() => setIsCompactDensity(prev => !prev)}
            className="px-3 py-1.5 bg-surface-container hover:bg-surface-bright border border-outline-variant/10 text-on-surface-variant hover:text-on-surface rounded-lg text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
            title={t('customer.transactions.filters.toggleDensityTitle')}
          >
            {isCompactDensity ? <AlignJustify className="w-3.5 h-3.5" /> : <List className="w-3.5 h-3.5" />}
            <span>{isCompactDensity ? t('customer.transactions.filters.compactView') : t('customer.transactions.filters.comfortableView')}</span>
          </button>
          <button
            onClick={handleClearFilters}
            className="px-3 py-1.5 bg-surface-container hover:bg-surface-bright border border-outline-variant/10 text-on-surface-variant hover:text-on-surface rounded-lg text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <FilterX className="w-3.5 h-3.5" />
            <span>{t('customer.transactions.filters.clearFilters')}</span>
          </button>
        </div>
      </div>

    </div>
  );
};
