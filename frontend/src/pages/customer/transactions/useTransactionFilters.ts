import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CurrentUser } from '../../../context/appContextTypes';
import { TransactionQueryFilters, useDebouncedValue } from '../../../hooks/useTransactionsQuery';
import { SortColumn } from './SortableHeader';

interface UseTransactionFiltersDeps {
  selectedSiteFilter: string;
  isManagerMode: boolean;
  currentUser: CurrentUser;
}

/** Filtre, sıralama ve sayfa durumu; URL ile senkron. */
export function useTransactionFilters({ selectedSiteFilter, isManagerMode, currentUser }: UseTransactionFiltersDeps) {
  // FE-802 AC: "Filtreler URL ile senkron olmalıdır" (?page=1&site=...&startDate=...)
  // — sayfa yenilenince/bağlantı paylaşılınca filtreler ÖNCEDEN kayboluyordu.
  // Başlangıç durumu URL'den okunuyor (varsa), sonraki her değişiklik
  // aşağıdaki yazıcı effect'le GERİ URL'e yazılıyor.
  const [searchParams, setSearchParams] = useSearchParams();

  // Filter States
  const [startDate, setStartDate] = useState<string>(() => searchParams.get('startDate') || '');
  const [endDate, setEndDate] = useState<string>(() => searchParams.get('endDate') || '');
  const [siteFilter, setSiteFilter] = useState<string>(() => searchParams.get('site') || selectedSiteFilter);
  const [searchTerm, setSearchTerm] = useState<string>(() => searchParams.get('q') || '');
  const [driverFilter, setDriverFilter] = useState<string>(() => searchParams.get('driver') || 'TÜMÜ');
  const [pumpStatusFilter, setPumpStatusFilter] = useState<string>(() => searchParams.get('pumpStatus') || 'TÜMÜ');
  const [selectedType, setSelectedType] = useState<string>(() => searchParams.get('type') || 'TÜMÜ');
  // FE-812 Kapsam: "Gelişmiş filtre paneli: ... araç, ... tank." Önceden
  // bunlar yalnızca serbest metin "Arama" kutusunun (ILIKE birleşik) dolaylı
  // kapsamındaydı — REP-711'in (bkz. backend rep711DispenseMovement.ts)
  // AYRI alanlarıyla tutarlı, kendi filtreleri eklendi.
  const [vehicleFilter, setVehicleFilter] = useState<string>(() => searchParams.get('vehicle') || '');
  const [tankFilter, setTankFilter] = useState<string>(() => searchParams.get('tank') || 'TÜMÜ');

  // FE-812 AC: "sütun sıralama." Varsayılan backend'le AYNI (created_at DESC).
  const [sortBy, setSortBy] = useState<SortColumn>(() => (searchParams.get('sortBy') as SortColumn) || 'created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(() => (searchParams.get('sortDir') as 'asc' | 'desc') || 'desc');

  // Pagination State
  const [currentPage, setCurrentPage] = useState<number>(() => {
    const fromUrl = Number(searchParams.get('page'));
    return Number.isFinite(fromUrl) && fromUrl > 0 ? Math.floor(fromUrl) : 1;
  });
  const pageSize = 10;

  // Sync with global header site filter if user changes header — İLK
  // render'da ÇALIŞTIRILMAZ (yukarıdaki lazy initializer zaten URL'deki
  // 'site' parametresini YA DA header'ın o anki değerini kullanıyor; bu
  // effect ilk seferde de çalışsaydı URL'den geri yüklenen siteFilter'ı
  // hemen ÜZERİNE yazardı).
  const isFirstSiteSyncRef = useRef(true);
  useEffect(() => {
    if (isFirstSiteSyncRef.current) {
      isFirstSiteSyncRef.current = false;
      return;
    }
    setSiteFilter(selectedSiteFilter);
    setCurrentPage(1);
  }, [selectedSiteFilter]);

  // FE-802 Kapsam: "Arama girdilerinde 300ms debounce" — arama kutusu her
  // tuş vuruşunda değil, kullanıcı yazmayı bitirdikten ~300ms sonra sunucuya gitsin.
  const debouncedSearchTerm = useDebouncedValue(searchTerm, 300);
  // FE-812 AC: "Arama girdilerinde 300ms debounce" — araç plakası filtresi
  // de serbest metin olduğundan AYNI kurala tabi.
  const debouncedVehicleFilter = useDebouncedValue(vehicleFilter, 300);

  // Filtre/sayfa değiştikçe URL'i GÜNCEL durumla senkron tutar (AC).
  // `replace: true` — her tuş vuruşunda/filtre değişiminde tarayıcı geçmişini
  // ŞİŞİRMEMEK için (aksi halde "geri" tuşu kullanılamaz hale gelirdi).
  // Varsayılan değerler ('TÜMÜ', boş, page 1) URL'i kirletmemek için hiç yazılmaz.
  useEffect(() => {
    const params: Record<string, string> = {};
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
    if (siteFilter !== 'TÜMÜ') params.site = siteFilter;
    if (vehicleFilter) params.vehicle = vehicleFilter;
    if (driverFilter !== 'TÜMÜ') params.driver = driverFilter;
    if (tankFilter !== 'TÜMÜ') params.tank = tankFilter;
    if (pumpStatusFilter !== 'TÜMÜ') params.pumpStatus = pumpStatusFilter;
    if (selectedType !== 'TÜMÜ') params.type = selectedType;
    if (searchTerm) params.q = searchTerm;
    if (sortBy !== 'created_at') params.sortBy = sortBy;
    if (sortDir !== 'desc') params.sortDir = sortDir;
    if (currentPage > 1) params.page = String(currentPage);
    setSearchParams(params, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate, siteFilter, vehicleFilter, driverFilter, tankFilter, pumpStatusFilter, selectedType, searchTerm, sortBy, sortDir, currentPage]);

  // Sunucuya gidecek filtre seti — bunlardan biri değiştiğinde React Query
  // otomatik olarak yeni bir sayfa isteği atar (queryKey bu nesneyi içeriyor).
  const filters: TransactionQueryFilters = useMemo(() => ({
    page: currentPage,
    pageSize,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    siteName: siteFilter !== 'TÜMÜ' ? siteFilter : undefined,
    vehiclePlate: debouncedVehicleFilter || undefined,
    driverName: driverFilter !== 'TÜMÜ' ? driverFilter : undefined,
    tankName: tankFilter !== 'TÜMÜ' ? tankFilter : undefined,
    pumpStatus: pumpStatusFilter !== 'TÜMÜ' ? (pumpStatusFilter as any) : undefined,
    type: selectedType !== 'TÜMÜ' ? (selectedType as any) : undefined,
    search: debouncedSearchTerm || undefined,
    sortBy,
    sortDir
  }), [currentPage, startDate, endDate, siteFilter, debouncedVehicleFilter, driverFilter, tankFilter, pumpStatusFilter, selectedType, debouncedSearchTerm, sortBy, sortDir]);

  // Clear filters
  const handleClearFilters = () => {
    setStartDate('');
    setEndDate('');
    setSiteFilter(!isManagerMode && currentUser?.siteName ? currentUser.siteName : 'TÜMÜ');
    setSearchTerm('');
    setVehicleFilter('');
    setDriverFilter('TÜMÜ');
    setTankFilter('TÜMÜ');
    setPumpStatusFilter('TÜMÜ');
    setSelectedType('TÜMÜ');
    setCurrentPage(1);
  };

  // FE-812 AC: "sütun sıralama." Aynı sütuna tekrar tıklamak yönü çevirir;
  // farklı bir sütuna tıklamak o sütunu DESC (en yeni/en büyük önce) başlatır.
  const handleSortClick = (column: SortColumn) => {
    if (sortBy === column) {
      setSortDir(prev => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(column);
      setSortDir('desc');
    }
    setCurrentPage(1);
  };

  return {
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    siteFilter,
    setSiteFilter,
    searchTerm,
    setSearchTerm,
    driverFilter,
    setDriverFilter,
    pumpStatusFilter,
    setPumpStatusFilter,
    selectedType,
    setSelectedType,
    vehicleFilter,
    setVehicleFilter,
    tankFilter,
    setTankFilter,
    sortBy,
    sortDir,
    currentPage,
    setCurrentPage,
    debouncedSearchTerm,
    debouncedVehicleFilter,
    filters,
    handleClearFilters,
    handleSortClick
  };
}

export type UseTransactionFiltersState = ReturnType<typeof useTransactionFilters>;
