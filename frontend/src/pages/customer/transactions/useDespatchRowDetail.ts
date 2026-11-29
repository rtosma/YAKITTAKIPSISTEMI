import { useState } from 'react';
import { CurrentUser } from '../../../context/appContextTypes';
import { DespatchAdviceStatus } from '../../../types';

export const DESPATCH_STATUS_VIEW_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'];

interface UseDespatchRowDetailDeps {
  currentUser: CurrentUser;
  fetchTransactionDespatchStatus: (transactionId: string) => Promise<DespatchAdviceStatus | null>;
}

/** Açık satır ve (istek üzerine çekilen) e-İrsaliye durumu. */
export function useDespatchRowDetail({ currentUser, fetchTransactionDespatchStatus }: UseDespatchRowDetailDeps) {
  // FE-812 Kapsam: "Satır detayında ... e-İrsaliye durumu." Açık satırın id'si
  // + o satır için (on-demand, lazy) çekilen e-İrsaliye durumu.
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [despatchStatus, setDespatchStatus] = useState<DespatchAdviceStatus | null | 'loading' | 'forbidden'>(null);

  // FE-812 Kapsam: "Satır detayında ... e-İrsaliye durumu." Aynı satıra
  // tekrar tıklamak kapatır; başka bir satıra tıklamak o satırın durumunu
  // (on-demand) çeker.
  const handleToggleRowDetail = async (transactionId: string) => {
    if (expandedRowId === transactionId) {
      setExpandedRowId(null);
      return;
    }
    setExpandedRowId(transactionId);
    // Backend DESPATCH_TRANSMISSION_VIEW_ROLES'da yok (PUMP_OPERATOR) —
    // hiç çağrı yapılmaz, "henüz oluşturulmadı" gibi YANILTICI bir mesaj
    // yerine doğrudan yetkisiz olduğu belirtilir.
    if (!currentUser || !DESPATCH_STATUS_VIEW_ROLES.includes(currentUser.role)) {
      setDespatchStatus('forbidden');
      return;
    }
    setDespatchStatus('loading');
    const status = await fetchTransactionDespatchStatus(transactionId);
    setDespatchStatus(status);
  };

  return { expandedRowId, despatchStatus, handleToggleRowDetail };
}
