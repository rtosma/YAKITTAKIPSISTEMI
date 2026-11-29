import { useState } from 'react';
import { Driver, FuelTransaction, SiteDetail, Tank, Vehicle } from '../../../types';
import { apiFetch } from '../../../utils/api';
import { toDriver, toTank, toTransaction, toVehicle } from '../../apiMappers';
import { ShowToast } from '../../appContextTypes';

/** Panelin ortak listeleri ve bunları DB'den tazeleyen okuma çağrıları. */
export function useFleetLists(showToast: ShowToast) {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [tanks, setTanks] = useState<Tank[]>([]);
  const [sites, setSites] = useState<string[]>([]);
  const [siteDetails, setSiteDetails] = useState<SiteDetail[]>([]);
  const [transactions, setTransactions] = useState<FuelTransaction[]>([]);
  // Tank göstergelerinin dolum animasyonunu yeniden tetikler.
  const [tankRefreshKey, setTankRefreshKey] = useState<number>(0);

  const fetchSites = async () => {
    try {
      const response = await apiFetch('/sites');
      if (response.success && response.data) {
        setSites(response.data);
      }
    } catch (err: any) {
      console.error('Şantiyeler getirilirken hata:', err);
    }
  };

  // FE-807: SitesPage'in kart listesindeki GERÇEK konum — fetchSites()
  // (üstte) yalnızca ad döndüğünden (bkz. tenantDb.ts getTenantSites
  // yorumu) SitesPage önceden her şantiye için 'Türkiye' UYDURUYORDU.
  const fetchSiteDetails = async () => {
    try {
      const response = await apiFetch('/sites/details');
      if (response.success && response.data) {
        setSiteDetails(response.data);
      }
    } catch (err: any) {
      console.error('Şantiye detayları getirilirken hata:', err);
    }
  };

  const fetchVehicles = async () => {
    try {
      const response = await apiFetch('/vehicles');
      if (response.success && response.data) {
        setVehicles(response.data.map(toVehicle));
      }
    } catch (err: any) {
      showToast(`Araçlar getirilirken hata: ${err.message}`, 'error');
    }
  };

  const fetchDrivers = async () => {
    try {
      const response = await apiFetch('/drivers');
      if (response.success && response.data) {
        setDrivers(response.data.map(toDriver));
      }
    } catch (err: any) {
      showToast(`Şoförler getirilirken hata: ${err.message}`, 'error');
    }
  };

  const fetchTanks = async () => {
    try {
      const response = await apiFetch('/tanks');
      if (response.success && response.data) {
        setTanks(response.data.map(toTank));
      }
    } catch (err: any) {
      showToast(`Tanklar getirilirken hata: ${err.message}`, 'error');
    }
  };

  const fetchTransactions = async () => {
    try {
      // Bu global liste; genel bakış/arşiv gibi widget'ların "son N hareket"
      // ihtiyacı için tek seferde çekiliyor. Tam sayfalı/filtreli geçmiş tablosu
      // (TransactionsPage) kendi TanStack Query kancasıyla ayrıca sunucu taraflı
      // sayfalama yapıyor (bkz. src/hooks/useTransactionsQuery.ts) — FE-802.
      //
      // TEST_PLAN §2.2/§3.3 — burada önceden pageSize=200 isteniyordu, ama
      // backend sözleşmesi pageSize ≤ 100 (transactionQuerySchema; DoS sınırı,
      // test_input_boundaries ile kilitli). İstek HER SEFERİNDE 400 alıyordu:
      // bu liste FE-802'nin eklendiği günden (aca7241) beri hiç yüklenmiyordu ve
      // her ikmalden sonra hata toast'ı çıkıyordu. E2E "sayfa yüklenirken
      // başarısız API çağrısı yok" kontrolü (e2e/api-contract.spec.ts) buldu.
      const response = await apiFetch('/transactions?page=1&pageSize=100');
      if (response.success && response.data) {
        setTransactions(response.data.map(toTransaction));
      }
    } catch (err: any) {
      showToast(`İkmal geçmişi getirilirken hata: ${err.message}`, 'error');
    }
  };

  const triggerTankRefresh = async () => {
    // Önceden bu fonksiyon backend'e hiç sormadan sadece animasyon anahtarını
    // artırıp "yenilendi" toast'ı gösteriyordu — kullanıcı gerçekte bayat veri
    // görmeye devam ediyordu. Artık gerçekten fetchTanks() ile DB'den taze
    // veri çekip öyle güncelliyor.
    await fetchTanks();
    setTankRefreshKey(prev => prev + 1);
    showToast('Tank verileri ve göstergeleri yenilendi', 'info');
  };

  return {
    vehicles,
    drivers,
    tanks,
    setTanks,
    sites,
    siteDetails,
    transactions,
    setTransactions,
    tankRefreshKey,
    triggerTankRefresh,
    fetchSites,
    fetchSiteDetails,
    fetchVehicles,
    fetchDrivers,
    fetchTanks,
    fetchTransactions
  };
}

export type FleetLists = ReturnType<typeof useFleetLists>;
