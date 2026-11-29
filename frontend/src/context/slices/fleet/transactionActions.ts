import { DespatchAdviceStatus, FuelTransaction } from '../../../types';
import { apiFetch } from '../../../utils/api';
import { ShowToast } from '../../appContextTypes';
import { FleetLists } from './useFleetLists';

type Deps = Pick<FleetLists, 'fetchTransactions' | 'fetchTanks'> & { showToast: ShowToast };

export function createTransactionActions({ showToast, fetchTransactions, fetchTanks }: Deps) {
  // Önceden bu fonksiyon backend'e hiç yazmadan yalnızca local React state'i
  // güncelliyordu (bir sonraki fetchTanks()/sayfa yenilemesinde kayıp
  // gidiyordu) ve tank seviyesini de yalnızca client tarafında düşürüyordu.
  // Artık gerçek POST /dispense çağrısı yapıyor; tank seviyesi sunucuda
  // atomik olarak düşürülüyor, ardından transactions ve tanks yeniden çekiliyor.
  const addFuelTransaction = async (newTx: Omit<FuelTransaction, 'id' | 'timestamp'>) => {
    try {
      await apiFetch('/dispense', {
        method: 'POST',
        body: JSON.stringify({
          siteName: newTx.siteName,
          vehiclePlate: newTx.vehiclePlate,
          driverName: newTx.driverName,
          tankName: newTx.tankName,
          amountLiters: newTx.amountLiters,
          flowRateLpm: newTx.flowRateLpm,
          pumpStatus: newTx.pumpStatus,
          type: newTx.type,
          rfidAuth: newTx.rfidAuth
        })
      });

      await Promise.all([fetchTransactions(), fetchTanks()]);
      showToast(`İkmal kaydedildi: ${newTx.vehiclePlate} — ${newTx.amountLiters} Litre`);
    } catch (err: any) {
      showToast(`İkmal kaydedilirken hata: ${err.message}`, 'error');
      throw err;
    }
  };

  const fetchTransactionDespatchStatus = async (transactionId: string): Promise<DespatchAdviceStatus | null> => {
    try {
      const response = await apiFetch(`/transactions/${transactionId}/e-irsaliye/status`);
      return response.success ? response.data : null;
    } catch (err: any) {
      // 404 ("henüz üretilmiş bir e-İrsaliye yok") bu akışta BEKLENEN bir
      // durumdur — hata toast'u göstermeden sessizce null dönülür. Gerçek bir
      // sunucu/yetki hatası ayrı bir durumdur ama burada da UI'ı bozmamak
      // için null'a düşürülüyor; satır detayı bunu "henüz oluşturulmadı" gösterir.
      if (err.status !== 404) console.error('e-İrsaliye durumu getirilirken hata:', err);
      return null;
    }
  };

  return { addFuelTransaction, fetchTransactionDespatchStatus };
}
