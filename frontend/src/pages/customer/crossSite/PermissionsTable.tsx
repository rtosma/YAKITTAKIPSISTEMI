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
    <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6">
      <div className="bg-surface-container-lowest overflow-x-auto rounded-lg border border-outline-variant/10">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-surface-container-high/30 border-b border-outline-variant/10 text-on-surface-variant uppercase text-[10px] font-bold tracking-widest">
              <th className="py-3.5 px-4">{t('customer.crossSite.table.vehiclePlate')}</th>
              <th className="py-3.5 px-4">{t('customer.crossSite.table.driver')}</th>
              <th className="py-3.5 px-4">{t('customer.crossSite.table.homeSite')}</th>
              <th className="py-3.5 px-4">{t('customer.crossSite.table.targetSite')}</th>
              <th className="py-3.5 px-4">{t('customer.crossSite.table.allowedLiters')}</th>
              <th className="py-3.5 px-4">{t('customer.crossSite.table.usedLiters')}</th>
              <th className="py-3.5 px-4">{t('customer.crossSite.table.expiryDate')}</th>
              <th className="py-3.5 px-4">{t('customer.crossSite.table.status')}</th>
              <th className="py-3.5 px-4 text-right">{t('customer.crossSite.table.action')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/10 font-mono">
            {visiblePermissions.map(p => (
              <tr key={p.id} data-testid="crosssite-row" data-plate={p.vehiclePlate} data-target-site={p.targetSite} data-permission-status={p.status} className="hover:bg-surface-container-low transition-colors">
                <td className="py-3.5 px-4 font-black text-primary text-sm">{p.vehiclePlate}</td>
                <td className="py-3.5 px-4 text-on-surface font-bold">{p.driverName}</td>
                <td className="py-3.5 px-4 text-on-surface-variant">{p.homeSite}</td>
                <td className="py-3.5 px-4 text-emerald-700 font-bold">{p.targetSite}</td>
                <td className="py-3.5 px-4 text-on-surface">{p.allowedLiters} L</td>
                <td className="py-3.5 px-4 text-on-surface-variant">{p.usedLiters} L</td>
                <td className="py-3.5 px-4 text-on-surface-variant">{p.expiryDate}</td>
                <td className="py-3.5 px-4">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                    p.status === 'AKTİF' ? 'bg-green-500/10 border-green-500/20 text-emerald-700' : 'bg-red-500/10 border-red-500/20 text-red-600'
                  }`}>
                    {p.status}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-right">
                  <button
                    onClick={() => toggleCrossSiteStatus(p.id)}
                    className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-primary text-[11px] font-bold rounded-lg transition-colors cursor-pointer"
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
