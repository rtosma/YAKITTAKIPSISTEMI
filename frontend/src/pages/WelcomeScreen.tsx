import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Construction, Building2, Terminal, ArrowRight } from 'lucide-react';

export const WelcomeScreen: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col justify-between p-6 md:p-12 font-sans antialiased relative overflow-hidden">
      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary via-secondary to-primary opacity-50" />
      <div className="absolute -top-24 -left-24 w-96 h-96 bg-primary/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-secondary/5 rounded-full blur-3xl pointer-events-none" />

      {/* Brand Header */}
      <header className="flex items-center justify-between border-b border-outline-variant/20 pb-6 max-w-5xl w-full mx-auto relative z-10">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-lg bg-primary-container text-on-primary-container flex items-center justify-center shadow-inner">
            <Construction className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-black text-primary text-lg tracking-tight uppercase">SAHA YAKIT</h1>
            <p className="text-[10px] text-on-surface-variant uppercase tracking-widest font-bold opacity-70">
              Yakıt Takip & Şantiye Kontrol Sistemi
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3 py-1 bg-surface-container-low border border-primary/20 rounded">
          <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
          <span className="text-[10px] text-primary font-bold uppercase tracking-wider">SİSTEM ÇEVRİMİÇİ</span>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-5xl w-full mx-auto my-12 space-y-12 relative z-10">
        <div className="text-center space-y-2 max-w-2xl mx-auto">
          <span className="text-[10px] font-black text-primary uppercase tracking-[0.3em]">
            KONTROL MERKEZİ SEÇİMİ
          </span>
          <h2 className="text-3xl md:text-4xl font-black text-on-surface tracking-tight uppercase">
            Giriş Yapmak İstediğiniz Paneli Seçin
          </h2>
          <p className="text-sm text-on-surface-variant font-medium leading-relaxed">
            Müşteri firmalar kendi şantiyelerini ve araç ikmallerini yönetirken; geliştirici ekibi tüm sistemi ve IoT donanım loglarını denetler.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <motion.div
            whileHover={{ y: -4 }}
            transition={{ duration: 0.2 }}
            onClick={() => navigate('/panel')}
            className="bg-surface-container-low border border-outline-variant/20 hover:border-primary border-l-4 border-l-primary rounded-xl p-8 cursor-pointer flex flex-col justify-between space-y-8 group transition-all"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-lg bg-primary-container text-on-primary-container flex items-center justify-center shadow-inner">
                  <Building2 className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded bg-primary-container/10 text-primary border border-primary/20">
                  FİRMA PORTALI
                </span>
              </div>

              <div>
                <h3 className="text-xl font-black text-on-surface uppercase tracking-tight group-hover:text-primary transition-colors">
                  Müşteri Paneli
                </h3>
                <p className="text-xs text-on-surface-variant font-bold uppercase tracking-wider mt-1">
                  Yönetici & Şantiye Kontrolü
                </p>
              </div>

              <p className="text-xs text-on-surface-variant font-medium leading-relaxed">
                Şantiye bazlı tank doluluk seviyelerini, araç ikmal kayıtlarını, debimetre hareketlerini ve çapraz şantiye yetkilendirmelerini inceleyin.
              </p>
            </div>

            <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-between text-xs font-black uppercase tracking-widest text-primary">
              <span>Müşteri Paneline Giriş Yap</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -4 }}
            transition={{ duration: 0.2 }}
            onClick={() => navigate('/admin')}
            className="bg-surface-container-low border border-outline-variant/20 hover:border-secondary border-l-4 border-l-secondary rounded-xl p-8 cursor-pointer flex flex-col justify-between space-y-8 group transition-all"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-lg bg-secondary-container text-on-primary-container flex items-center justify-center shadow-inner">
                  <Terminal className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded bg-secondary/10 text-secondary border border-secondary/20">
                  SÜPER ADMİN
                </span>
              </div>

              <div>
                <h3 className="text-xl font-black text-on-surface uppercase tracking-tight group-hover:text-secondary transition-colors">
                  Geliştirici Paneli
                </h3>
                <p className="text-xs text-on-surface-variant font-bold uppercase tracking-wider mt-1">
                  Sistem Yönetimi & Donanım Telemetrisi
                </p>
              </div>

              <p className="text-xs text-on-surface-variant font-medium leading-relaxed">
                Tüm kiracı (tenant) firmaları yönetin, e-İrsaliye / AI modül lisanslarını açıp kapatın ve ESP32 IoT cihazlarından gelen canlı MQTT loglarını izleyin.
              </p>
            </div>

            <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-between text-xs font-black uppercase tracking-widest text-secondary">
              <span>Geliştirici Paneline Giriş Yap</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </div>
          </motion.div>
        </div>
      </main>

      <footer className="text-center text-[10px] text-on-surface-variant/60 font-bold uppercase tracking-[0.2em] max-w-5xl w-full mx-auto pt-6 border-t border-outline-variant/10 relative z-10">
        © 2026 SAHA YAKIT — Endüstriyel Yakıt Takip Mimarisi
      </footer>
    </div>
  );
};
