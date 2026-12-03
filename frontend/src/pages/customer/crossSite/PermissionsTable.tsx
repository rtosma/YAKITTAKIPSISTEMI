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
    <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 overflow-x-auto">
      <table className="w-full text-left text-xs border-collapse">
        <thead>
          <tr className="border-b border-[#353535] text-[#d5c4ab] uppercase text-[10px] tracking-wider font-mono">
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
        <tbody className="divide-y divide-[#353535] font-mono">
          {visiblePermissions.map(p => (
            <tr key={p.id} data-testid="crosssite-row" data-plate={p.vehiclePlate} data-target-site={p.targetSite} data-permission-status={p.status} className="hover:bg-[#282726] transition-colors">
              <td className="py-3.5 px-4 font-black text-[#ffdca1] text-sm">{p.vehiclePlate}</td>
              <td className="py-3.5 px-4 text-[#e5e2e1] font-bold">{p.driverName}</td>
              <td className="py-3.5 px-4 text-[#d5c4ab]">{p.homeSite}</td>
              <td className="py-3.5 px-4 text-[#a1e8a2] font-bold">{p.targetSite}</td>
              <td className="py-3.5 px-4 text-[#e5e2e1]">{p.allowedLiters} L</td>
              <td className="py-3.5 px-4 text-[#d5c4ab]">{p.usedLiters} L</td>
              <td className="py-3.5 px-4 text-[#d5c4ab]">{p.expiryDate}</td>
              <td className="py-3.5 px-4">
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  p.status === 'AKTİF' ? 'bg-[#a1e8a2]/10 text-[#a1e8a2]' : 'bg-[#ffb4ab]/10 text-[#ffb4ab]'
                }`}>
                  {p.status}
                </span>
              </td>
              <td className="py-3.5 px-4 text-right">
                <button
                  onClick={() => toggleCrossSiteStatus(p.id)}
                  className="px-3 py-1 bg-[#20201f] hover:bg-[#282726] border border-[#353535] text-[#ffdca1] text-[11px] font-bold rounded-lg cursor-pointer"
                >
                  {p.status === 'AKTİF' ? t('common.close') : t('customer.crossSite.table.activate')}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
