import React from 'react';
import { useTranslation } from 'react-i18next';
import { Fuel, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatTime } from '../../utils/format';
import { usePermissions } from '../../hooks/usePermissions';

/**
 * FE-810 AC: "Kota tükendiğinde ekrana anlık uyarı düşmelidir (FUEL-402.2)."
 * RfidUnmatchedAlerts İLE AYNI desen (backend Socket.io 'quota:exhausted'
 * olayı, bkz. tenantDb.ts recordCrossSiteDenialFromError). Bu, GENEL
 * fuel_quotas (FUEL-402.1) için DEĞİL — araştırıldı, o sistem gerçek ikmal
 * yetkilendirmesinde HİÇ kontrol edilmiyor (yalnızca bakiye gösterimi için
 * var). Gerçek zamanlı reddedilen TEK kota mekanizması çapraz şantiye
 * izninin (cross_site_permissions) kendisidir — bu yüzden burada "hızlı
 * tanımlama" (RFID'deki gibi) YOK: tek mantıklı aksiyon, CrossSitePage'den
 * izni manuel artırmak/yenilemek, otomatikleştirilmedi (ticket bunu istemiyor).
 *
 * Rol kısıtı backend QUOTA_MANAGER_ROLES İLE AYNI.
 */
export const QuotaExhaustedAlerts: React.FC = () => {
  const { t } = useTranslation();
  const { quotaExhaustedAlerts, dismissQuotaExhaustedAlert } = useApp();
  const { can } = usePermissions();

  if (!can('quotas.view')) return null;
  if (quotaExhaustedAlerts.length === 0) return null;

  return (
    <div className="fixed top-6 left-6 z-40 space-y-2 w-80 max-w-[calc(100vw-3rem)]" data-testid="quota-exhausted-alerts">
      {quotaExhaustedAlerts.map((alert) => (
        <div
          key={`${alert.permissionId}-${alert.occurredAt}`}
          data-testid="quota-exhausted-alert"
          className="bg-surface-container-low border border-red-500/40 rounded-xl p-4 shadow-2xl font-mono text-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <Fuel className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-bold text-red-600">{t('components.quotaExhausted.title')}</p>
                <p className="text-on-surface-variant mt-0.5 truncate">
                  {alert.vehiclePlate} — {alert.homeSite || t('components.quotaExhausted.unknownSite')} → {alert.targetSite}
                </p>
                <p className="text-on-surface-variant/70 text-[10px] mt-0.5">
                  {t('components.quotaExhausted.usageSummary', {
                    used: alert.usedLiters ?? '-',
                    allowed: alert.allowedLiters ?? '-',
                    time: formatTime(alert.occurredAt, { seconds: true })
                  })}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => dismissQuotaExhaustedAlert(alert.permissionId, alert.occurredAt)}
              aria-label={t('common.close')}
              className="text-on-surface-variant hover:text-red-600 transition-colors cursor-pointer shrink-0"
              data-testid="quota-exhausted-alert-dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};
