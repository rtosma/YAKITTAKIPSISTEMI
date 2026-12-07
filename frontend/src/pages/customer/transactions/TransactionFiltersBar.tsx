import React from 'react';
import { Lock, Search } from 'lucide-react';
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
}

const filterFieldClass =
  'w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all';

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
}) => {
  return (
    <div className="bg-surface-container-low border border-outline-variant/15 px-3.5 py-2.5 rounded-xl">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 gap-2 items-center">
        <input
          type="date"
          aria-label="Başlangıç Tarihi"
          title="Başlangıç Tarihi"
          value={startDate}
          onChange={(e) => { setStartDate(e.target.value); setCurrentPage(1); }}
          className={`${filterFieldClass} font-mono`}
        />

        <input
          type="date"
          aria-label="Bitiş Tarihi"
          title="Bitiş Tarihi"
          value={endDate}
          onChange={(e) => { setEndDate(e.target.value); setCurrentPage(1); }}
          className={`${filterFieldClass} font-mono`}
        />

        {isManagerMode ? (
          <select
            aria-label="Şantiye"
            value={siteFilter}
            onChange={(e) => { setSiteFilter(e.target.value); setCurrentPage(1); }}
            className={filterFieldClass}
          >
            <option value="TÜMÜ" className="bg-surface-container-low text-on-surface">Tüm Şantiyeler</option>
            {currentCompany.sites.map(s => (
              <option key={s.id} value={s.name} className="bg-surface-container-low text-on-surface">
                {s.name}
              </option>
            ))}
          </select>
        ) : (
          <div className="w-full bg-surface-container-lowest border border-primary/30 text-primary text-xs rounded-lg px-2.5 py-1.5 font-semibold flex items-center gap-1.5 truncate select-none">
            <Lock className="w-3 h-3 shrink-0" />
            <span className="truncate">{currentUser?.siteName || selectedSiteFilter}</span>
          </div>
        )}

        <input
          type="text"
          aria-label="Araç Plakası"
          data-testid="filter-vehicle"
          value={vehicleFilter}
          onChange={(e) => { setVehicleFilter(e.target.value); setCurrentPage(1); }}
          placeholder="Plaka..."
          className={`${filterFieldClass} font-mono`}
        />

        <select
          aria-label="Şoför"
          value={driverFilter}
          onChange={(e) => { setDriverFilter(e.target.value); setCurrentPage(1); }}
          className={filterFieldClass}
        >
          <option value="TÜMÜ" className="bg-surface-container-low text-on-surface">Tüm Şoförler</option>
          {drivers.map(d => (
            <option key={d.id} value={d.name} className="bg-surface-container-low text-on-surface">
              {d.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Tank"
          data-testid="filter-tank"
          value={tankFilter}
          onChange={(e) => { setTankFilter(e.target.value); setCurrentPage(1); }}
          className={filterFieldClass}
        >
          <option value="TÜMÜ" className="bg-surface-container-low text-on-surface">Tüm Tanklar</option>
          {tanks.map(t => (
            <option key={t.id} value={t.name} className="bg-surface-container-low text-on-surface">
              {t.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Pompa Durumu"
          value={pumpStatusFilter}
          onChange={(e) => { setPumpStatusFilter(e.target.value); setCurrentPage(1); }}
          className={filterFieldClass}
        >
          <option value="TÜMÜ" className="bg-surface-container-low text-on-surface">Tüm Durumlar</option>
          <option value="TAMAMLANTI" className="bg-surface-container-low text-on-surface">Tamamlandı</option>
          <option value="DURDURULDU" className="bg-surface-container-low text-on-surface">Durduruldu</option>
          <option value="ANOMALİ" className="bg-surface-container-low text-on-surface">Anomali</option>
        </select>

        <select
          aria-label="Yetki Tipi"
          data-testid="filter-type"
          value={selectedType}
          onChange={(e) => { setSelectedType(e.target.value); setCurrentPage(1); }}
          className={filterFieldClass}
        >
          <option value="TÜMÜ" className="bg-surface-container-low text-on-surface">Tüm Tipler</option>
          <option value="Otomatik" className="bg-surface-container-low text-on-surface">Otomatik</option>
          <option value="Manuel" className="bg-surface-container-low text-on-surface">Manuel</option>
          <option value="Çapraz Şantiye" className="bg-surface-container-low text-on-surface">Çapraz Şantiye</option>
          <option value="Çevrimdışı Senkron" className="bg-surface-container-low text-on-surface">Çevrimdışı</option>
        </select>

        <div className="relative">
          <input
            type="text"
            aria-label="Ara"
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
            placeholder="Ara..."
            className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg pl-7 pr-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
          />
          <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none" />
        </div>
      </div>
    </div>
  );
};
