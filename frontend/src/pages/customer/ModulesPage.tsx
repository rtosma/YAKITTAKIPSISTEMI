import React from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext';

export const ModulesPage: React.FC = () => {
  const { t } = useTranslation();
  const { currentCompany } = useApp();

  const moduleList = [
    {
      key: 'aiAnomaly',
      name: t('customer.modules.items.aiAnomaly.name'),
      icon: 'psychology',
      active: currentCompany.modules.aiAnomaly,
      desc: t('customer.modules.items.aiAnomaly.desc'),
      features: [
        t('customer.modules.items.aiAnomaly.feature1'),
        t('customer.modules.items.aiAnomaly.feature2'),
        t('customer.modules.items.aiAnomaly.feature3')
      ]
    },
    {
      key: 'eInvoice',
      name: t('customer.modules.items.eInvoice.name'),
      icon: 'receipt_long',
      active: currentCompany.modules.eInvoice,
      desc: t('customer.modules.items.eInvoice.desc'),
      features: [
        t('customer.modules.items.eInvoice.feature1'),
        t('customer.modules.items.eInvoice.feature2'),
        t('customer.modules.items.eInvoice.feature3')
      ]
    },
    {
      key: 'smartWarehouse',
      name: t('customer.modules.items.smartWarehouse.name'),
      icon: 'inventory_2',
      active: currentCompany.modules.smartWarehouse,
      desc: t('customer.modules.items.smartWarehouse.desc'),
      features: [
        t('customer.modules.items.smartWarehouse.feature1'),
        t('customer.modules.items.smartWarehouse.feature2'),
        t('customer.modules.items.smartWarehouse.feature3')
      ]
    },
    {
      key: 'maintenanceTrack',
      name: t('customer.modules.items.maintenanceTrack.name'),
      icon: 'build',
      active: currentCompany.modules.maintenanceTrack,
      desc: t('customer.modules.items.maintenanceTrack.desc'),
      features: [
        t('customer.modules.items.maintenanceTrack.feature1'),
        t('customer.modules.items.maintenanceTrack.feature2'),
        t('customer.modules.items.maintenanceTrack.feature3')
      ]
    },
    {
      key: 'driverScore',
      name: t('customer.modules.items.driverScore.name'),
      icon: 'military_tech',
      active: currentCompany.modules.driverScore,
      desc: t('customer.modules.items.driverScore.desc'),
      features: [
        t('customer.modules.items.driverScore.feature1'),
        t('customer.modules.items.driverScore.feature2'),
        t('customer.modules.items.driverScore.feature3')
      ]
    }
  ];

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className="bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono text-[#ffdca1] font-bold uppercase tracking-widest">
            {t('customer.modules.eyebrow')}
          </span>
          <h2 className="text-xl font-extrabold text-[#e5e2e1] uppercase mt-0.5">
            {t('customer.modules.title')}
          </h2>
          <p className="text-xs text-[#d5c4ab] mt-1">
            {t('customer.modules.subtitle', { company: currentCompany.name })}
          </p>
        </div>

        <div className="text-xs font-mono font-bold text-[#ffdca1] bg-[#20201f] border border-[#353535] px-4 py-2 rounded-xl">
          {t('customer.modules.licenseExpiry', { date: currentCompany.licenseExpiry })}
        </div>
      </div>

      {/* Modules Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {moduleList.map(m => (
          <div key={m.key} className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-[#20201f] border border-[#353535] text-[#ffdca1] flex items-center justify-center">
                  <span className="material-symbols-outlined text-xl">{m.icon}</span>
                </div>
                <span className={`text-[10px] font-mono font-bold px-2.5 py-1 rounded ${
                  m.active
                    ? 'bg-[#a1e8a2]/10 text-[#a1e8a2] border border-[#a1e8a2]/30'
                    : 'bg-[#ffb4ab]/10 text-[#ffb4ab] border border-[#ffb4ab]/30'
                }`}>
                  {m.active ? t('customer.modules.statusActive') : t('customer.modules.statusPassive')}
                </span>
              </div>

              <div>
                <h3 className="text-base font-extrabold text-[#e5e2e1]">{m.name}</h3>
                <p className="text-xs text-[#d5c4ab] leading-relaxed mt-1">{m.desc}</p>
              </div>

              <div className="pt-3 border-t border-[#353535] space-y-1">
                <span className="text-[10px] font-mono text-[#ffdca1] font-bold block uppercase">
                  {t('customer.modules.featuresHeading')}
                </span>
                <ul className="space-y-1">
                  {m.features.map((f, idx) => (
                    <li key={idx} className="text-xs text-[#d5c4ab] flex items-center space-x-2">
                      <span className="material-symbols-outlined text-sm text-[#a1e8a2]">check_circle</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="pt-4 border-t border-[#353535] text-[11px] font-mono text-[#d5c4ab]">
              {m.active ? t('customer.modules.footerActive') : t('customer.modules.footerPassive')}
            </div>
          </div>
        ))}
      </div>

    </div>
  );
};
