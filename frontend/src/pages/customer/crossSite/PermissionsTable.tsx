import React from 'react';
import { useTranslation } from 'react-i18next';
import { CrossSitePermission } from '../../../types';

interface PermissionsTableProps {
  visiblePermissions: CrossSitePermission[];
  toggleCrossSiteStatus: (id: string) => Promise<void>;
}

export const PermissionsTable: React.FC<PermissionsTableProps> = ({ visiblePermissions, toggleCrossSiteStatus }) => {
  const { t } = useTranslation();
  return (
    <div className="bg-surface-container-low border border-slate-200/90 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-100 text-on-surface-variant text-xs font-medium">
              <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.table.vehiclePlate')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.table.driver')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.table.homeSite')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.table.targetSite')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.table.allowedLiters')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.table.usedLiters')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.table.expiryDate')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.table.status')}</th>
              <th className="py-2.5 px-4 font-medium text-right">{t('customer.crossSite.table.action')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visiblePermissions.map(p => (
              <tr key={p.id} data-testid="crosssite-row" data-plate={p.vehiclePlate} data-target-site={p.targetSite} data-permission-status={p.status} className="hover:bg-slate-50/70 transition-colors">
                <td className="py-3 px-4 font-mono font-semibold text-on-surface whitespace-nowrap">{p.vehiclePlate}</td>
                <td className="py-3 px-4 text-on-surface font-medium">{p.driverName}</td>
                <td className="py-3 px-4 text-on-surface-variant">{p.homeSite}</td>
                <td className="py-3 px-4 text-primary font-medium">{p.targetSite}</td>
                <td className="py-3 px-4 font-mono text-on-surface tabular-nums">{p.allowedLiters} L</td>
                <td className="py-3 px-4 font-mono text-on-surface-variant tabular-nums">{p.usedLiters} L</td>
                <td className="py-3 px-4 font-mono text-on-surface-variant tabular-nums">{p.expiryDate}</td>
                <td className="py-3 px-4">
                  <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                    p.status === 'AKTİF' ? 'text-emerald-700' : 'text-red-600'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${p.status === 'AKTİF' ? 'bg-emerald-500' : 'bg-red-500'}`} />
                    {p.status}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    onClick={() => toggleCrossSiteStatus(p.id)}
                    className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface-variant hover:text-primary text-xs font-medium rounded-lg transition-colors cursor-pointer"
                  >
                    {p.status === 'AKTİF' ? t('common.close') : t('customer.crossSite.table.activate')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
