import React, { Dispatch, SetStateAction } from 'react';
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
  return (
    <div className="bg-[#1c1b1b] border border-[#514532]/25 p-4 rounded-xl space-y-4">

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        {/* Başlangıç Tarihi */}
        <div>
          <label className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">
            Başlangıç Tarihi
          </label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => { setStartDate(e.target.value); setCurrentPage(1); }}
            className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs font-mono rounded-md p-2 focus:outline-none focus:border-[#ffdca1]"
          />
        </div>

        {/* Bitiş Tarihi */}
        <div>
          <label className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">
            Bitiş Tarihi
          </label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => { setEndDate(e.target.value); setCurrentPage(1); }}
            className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs font-mono rounded-md p-2 focus:outline-none focus:border-[#ffdca1]"
          />
        </div>

        {/* Şantiye Dropdown */}
        <div>
          <label className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">
            Şantiye Seçimi
          </label>
          {isManagerMode ? (
            <select
              value={siteFilter}
              onChange={(e) => { setSiteFilter(e.target.value); setCurrentPage(1); }}
              className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]"
            >
              <option value="TÜMÜ">Tüm Şantiyeler</option>
              {currentCompany.sites.map(s => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="w-full bg-[#0e0e0e] border border-[#a1e8a2]/30 text-[#a1e8a2] text-xs rounded-md p-2 font-bold flex items-center space-x-1.5 select-none">
              <span className="material-symbols-outlined text-sm">lock</span>
              <span>{currentUser?.siteName || selectedSiteFilter}</span>
            </div>
          )}
        </div>

        {/* FE-812 Kapsam: "araç" — önceden yalnızca serbest metin Arama'nın dolaylı kapsamındaydı */}
        <div>
          <label className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">
            Araç Plakası
          </label>
          <input
            type="text"
            data-testid="filter-vehicle"
            value={vehicleFilter}
            onChange={(e) => { setVehicleFilter(e.target.value); setCurrentPage(1); }}
            placeholder="Plaka..."
            className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs font-mono rounded-md p-2 focus:outline-none focus:border-[#ffdca1]"
          />
        </div>

        {/* Şoför Dropdown */}
        <div>
          <label className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">
            Şoför
          </label>
          <select
            value={driverFilter}
            onChange={(e) => { setDriverFilter(e.target.value); setCurrentPage(1); }}
            className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]"
          >
            <option value="TÜMÜ">Tüm Şoförler</option>
            {drivers.map(d => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        {/* FE-812 Kapsam: "tank" */}
        <div>
          <label className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">
            Tank
          </label>
          <select
            data-testid="filter-tank"
            value={tankFilter}
            onChange={(e) => { setTankFilter(e.target.value); setCurrentPage(1); }}
            className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]"
          >
            <option value="TÜMÜ">Tüm Tanklar</option>
            {tanks.map(t => (
              <option key={t.id} value={t.name}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        {/* Pompa Durumu Dropdown */}
        <div>
          <label className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">
            Pompa Durumu
          </label>
          <select
            value={pumpStatusFilter}
            onChange={(e) => { setPumpStatusFilter(e.target.value); setCurrentPage(1); }}
            className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]"
          >
            <option value="TÜMÜ">Tümü</option>
            <option value="TAMAMLANTI">Başarılı / Tamamlandı</option>
            <option value="DURDURULDU">Durduruldu</option>
            <option value="ANOMALİ">Anomali / Şüpheli</option>
          </select>
        </div>

        {/* FE-812: "yetki tipi" — state/URL zaten vardı, bu seçim kutusu HİÇ yoktu (ölü alan) */}
        <div>
          <label className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">
            Yetki Tipi
          </label>
          <select
            data-testid="filter-type"
            value={selectedType}
            onChange={(e) => { setSelectedType(e.target.value); setCurrentPage(1); }}
            className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]"
          >
            <option value="TÜMÜ">Tümü</option>
            <option value="Otomatik">Otomatik (RFID/Cihaz)</option>
            <option value="Manuel">Manuel</option>
            <option value="Çapraz Şantiye">Çapraz Şantiye</option>
            <option value="Çevrimdışı Senkron">Çevrimdışı Senkron</option>
          </select>
        </div>

        {/* Arama Input (Plaka / Şoför / Tank serbest metin) */}
        <div>
          <label className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">
            Plaka / Arama
          </label>
          <div className="relative">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              placeholder="Plaka veya ara..."
              className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md pl-8 pr-2 p-2 focus:outline-none focus:border-[#ffdca1]"
            />
            <span className="material-symbols-outlined absolute left-2 top-1/2 -translate-y-1/2 text-[#d5c4ab] text-sm">
              search
            </span>
          </div>
        </div>
      </div>

      {/* Filter Bottom Bar: Results counter & Clear ghost button */}
      <div className="flex items-center justify-between pt-3 border-t border-[#514532]/20 text-xs font-mono">
        <span className="text-[#ffdca1] font-bold flex items-center gap-2">
          {totalCount} ikmal hareketi bulundu
          {isFetching && (
            <span className="w-3 h-3 border-2 border-[#ffdca1] border-t-transparent rounded-full animate-spin" title="Güncelleniyor..." />
          )}
        </span>

        <div className="flex items-center gap-2">
          {/* FE-812 Kapsam: "yoğunluk seçenekleri" — sunucuya gitmeyen, salt görüntüleme tercihi */}
          <button
            data-testid="density-toggle"
            onClick={() => setIsCompactDensity(prev => !prev)}
            className="px-3 py-1 bg-transparent hover:bg-[#353535] text-[#d5c4ab] hover:text-[#e5e2e1] rounded-md text-xs transition-colors flex items-center space-x-1 cursor-pointer"
            title="Satır yüksekliğini değiştir"
          >
            <span className="material-symbols-outlined text-sm">{isCompactDensity ? 'density_small' : 'density_large'}</span>
            <span>{isCompactDensity ? 'Sıkı Görünüm' : 'Geniş Görünüm'}</span>
          </button>
          <button
            onClick={handleClearFilters}
            className="px-3 py-1 bg-transparent hover:bg-[#353535] text-[#d5c4ab] hover:text-[#e5e2e1] rounded-md text-xs transition-colors flex items-center space-x-1 cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm">filter_alt_off</span>
            <span>Filtreleri Temizle</span>
          </button>
        </div>
      </div>

    </div>
  );
};
