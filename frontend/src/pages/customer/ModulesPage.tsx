import React from 'react';
import { useTranslation } from 'react-i18next';
import { Brain, FileText, Package, Wrench, Award, CheckCircle2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const ModulesPage: React.FC = () => {
  const { t } = useTranslation();
  const { currentCompany } = useApp();

  const moduleList = [
    {
      key: 'aiAnomaly',
      name: t('customer.modules.items.aiAnomaly.name'),
      Icon: Brain,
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
      Icon: FileText,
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
      Icon: Package,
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
      Icon: Wrench,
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
      Icon: Award,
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
    <div className="space-y-4">

      {/* Kompakt Üst Çubuk */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-on-surface tracking-tight">
          {t('customer.modules.title')}
        </h2>

        <span className="text-xs font-mono font-medium text-primary bg-primary/8 px-3 py-1 rounded-full shrink-0 tabular-nums">
          {t('customer.modules.licenseExpiry', { date: currentCompany.licenseExpiry })}
        </span>
      </div>

      {/* Modules Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {moduleList.map(m => {
          const IconComponent = m.Icon;
          return (
            <div key={m.key} className="bg-surface-container-low border border-slate-200/90 hover:border-slate-300 rounded-xl p-5 space-y-4 flex flex-col justify-between transition-colors">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-9 h-9 rounded-lg bg-slate-50 border border-slate-200/80 text-primary flex items-center justify-center shrink-0">
                    <IconComponent className="w-4 h-4" />
                  </div>
                  <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded-full ${
                    m.active
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-red-50 text-red-600'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${m.active ? 'bg-emerald-500' : 'bg-red-500'}`} />
                    {m.active ? t('customer.modules.statusActive') : t('customer.modules.statusPassive')}
                  </span>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-on-surface">{m.name}</h3>
                  <p className="text-xs text-on-surface-variant leading-relaxed mt-1">{m.desc}</p>
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <span className="text-[11px] font-medium text-on-surface-variant block">
                    {t('customer.modules.featuresHeading')}
                  </span>
                  <ul className="space-y-1.5">
                    {m.features.map((f, idx) => (
                      <li key={idx} className="text-xs text-on-surface-variant flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 text-xs text-on-surface-variant">
                {m.active ? t('customer.modules.footerActive') : t('customer.modules.footerPassive')}
              </div>
            </div>
          );
        })}
      </div>

    </div>
  );
};
