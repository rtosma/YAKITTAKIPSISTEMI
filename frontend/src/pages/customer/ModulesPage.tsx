import React from 'react';
import { Brain, FileText, Package, Wrench, Award, CheckCircle2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const ModulesPage: React.FC = () => {
  const { currentCompany } = useApp();

  const moduleList = [
    {
      key: 'aiAnomaly',
      name: 'AI Hırsızlık Tespiti',
      Icon: Brain,
      active: currentCompany.modules.aiAnomaly,
      desc: 'Anormal pompa çıkışı, gece saatlerinde beklenmeyen hareket tespiti ve debimetre-tank farkı analiz motoru.',
      features: ['Otomatik SMS & E-Posta Uyarısı', 'Gece İkmal Blokajı', 'Debimetre Sensör Doğrulama']
    },
    {
      key: 'eInvoice',
      name: 'e-İrsaliye Entegrasyonu',
      Icon: FileText,
      active: currentCompany.modules.eInvoice,
      desc: 'Saha teslimatı anında GİB UBL-TR uyumlu e-İrsaliye otomatik oluşturulması ve entegratöre iletilmesi.',
      features: ['GİB UBL-TR 1.2 Formatı', 'Dijital İrsaliye PDF Oluşturucu', 'Otomatik ERP Senkronizasyonu']
    },
    {
      key: 'smartWarehouse',
      name: 'Akıllı Ambar & Depo',
      Icon: Package,
      active: currentCompany.modules.smartWarehouse,
      desc: 'Saha yedek parça, madeni yağ, filtre ve şantiye ekipman stok takibi.',
      features: ['Barkod/QR Stok Girişi', 'Kritik Stok Uyarısı', 'Şantiye Zimmet Takibi']
    },
    {
      key: 'maintenanceTrack',
      name: 'Bakım & Arıza Takibi',
      Icon: Wrench,
      active: currentCompany.modules.maintenanceTrack,
      desc: 'Çalışma saati ve kilometre bazlı periyodik araç bakım hatırlatıcıları.',
      features: ['Çalışma Saati Sayacı', 'Yedek Parça Aşınma Raporu', 'Servis Geçmişi Logları']
    },
    {
      key: 'driverScore',
      name: 'Şoför Performans Skoru',
      Icon: Award,
      active: currentCompany.modules.driverScore,
      desc: 'Yakıt tüketim verimliliği ve rölatanti süresi analizine göre şoför sıralaması.',
      features: ['Rölanti İsraf Tespiti', 'Aylık Liderlik Tablosu', 'Tasarruf Teşvik Skorlaması']
    }
  ];

  return (
    <div className="space-y-8">

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-black font-mono text-primary uppercase tracking-[0.2em] block mb-1">
            FİRMA LİSANSLI PAKETLER
          </span>
          <h2 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase">
            Satın Alınan Ek Modüller
          </h2>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">
              {currentCompany.name} firmasına tanımlı aktif B2B SaaS yetkinlikleri
            </p>
          </div>
        </div>

        <div className="text-xs font-mono font-bold text-primary bg-surface-container-low border-l-4 border-primary px-4 py-2.5 rounded-r-lg shrink-0">
          Lisans Bitiş: {currentCompany.licenseExpiry}
        </div>
      </div>

      {/* Modules Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {moduleList.map(m => {
          const IconComponent = m.Icon;
          return (
            <div key={m.key} className="bg-surface-container-low border border-outline-variant/10 hover:border-outline-variant/30 rounded-xl p-6 space-y-4 flex flex-col justify-between transition-colors">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-surface-container-lowest border border-outline-variant/20 text-primary flex items-center justify-center shrink-0">
                    <IconComponent className="w-5 h-5" />
                  </div>
                  <span className={`text-[10px] font-mono font-black px-2.5 py-1 rounded border ${
                    m.active
                      ? 'bg-green-500/10 text-emerald-700 border-green-500/20'
                      : 'bg-red-500/10 text-red-600 border-red-500/20'
                  }`}>
                    {m.active ? 'PAKET AKTİF' : 'PASİF (SÜPER ADMİN YETKİSİ GEREKLİ)'}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-black text-on-surface">{m.name}</h3>
                  <p className="text-xs text-on-surface-variant leading-relaxed mt-1">{m.desc}</p>
                </div>

                <div className="pt-3 border-t border-outline-variant/10 space-y-1.5">
                  <span className="text-[10px] font-mono text-primary font-black block uppercase tracking-wider">
                    Modül Özellikleri:
                  </span>
                  <ul className="space-y-1.5">
                    {m.features.map((f, idx) => (
                      <li key={idx} className="text-xs text-on-surface-variant flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="pt-4 border-t border-outline-variant/10 text-[11px] font-mono text-on-surface-variant">
                {m.active ? 'Sisteminizle tam senkronize çalışıyor.' : 'Aktivasyon için geliştirici ekibiyle iletişime geçin.'}
              </div>
            </div>
          );
        })}
      </div>

    </div>
  );
};
