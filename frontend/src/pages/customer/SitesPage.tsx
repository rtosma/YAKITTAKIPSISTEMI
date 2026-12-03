import React, { useState, useMemo } from 'react';
import { Building2, MapPin, PlusCircle, Search, Trash2, Printer, Copy, AlertTriangle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SiteProvisioningResult } from '../../types';
import { EmptyState } from '../../components/EmptyState';
import { formatDateTime } from '../../utils/format';
import { Field, inputClass } from '../../components/ui/form';
import { Modal } from '../../components/ui/Modal';

// FE-807 Kapsam: "Çok adımlı sihirbaz: şantiye bilgileri → konum/geofence →
// sorumlu kullanıcı → özet." "Geofence" adımı BİLİNÇLİ OLARAK atlandı:
// `sites` tablosunda enlem/boylam/yarıçap alanı YOK (yalnızca serbest metin
// `location`) ve bu frontend'de bir harita kütüphanesi hiç kurulu değil —
// gerçek bir geofence seçici eklemek yeni bir veri modeli + yeni bir
// bağımlılık gerektirir, ayrı ve daha büyük bir iş (disclosed). "Sorumlu
// kullanıcı" adımı da AYRI bir GİRİŞ formu DEĞİL: AUTH-204 kullanıcıyı
// KENDİSİ üretiyor (admin bir isim/e-posta seçmiyor) — bu adım burada
// ÖZET + tek seferlik kimlik bilgisi gösterimine dönüşüyor.
type WizardStep = 'INFO' | 'LOCATION' | 'SUMMARY' | 'CREDENTIALS';

export const SitesPage: React.FC = () => {
  const { currentCompany, setSelectedSiteFilter, isManagerMode, currentUser, tanks, vehicles, sites, siteDetails, addSite, deleteSite, showToast } = useApp();
  const [searchTerm, setSearchTerm] = useState('');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<WizardStep>('INFO');
  const [newSiteName, setNewSiteName] = useState('');
  const [newSiteLocation, setNewSiteLocation] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  // FE-807 AC: "Parola yalnızca bir kez gösterilmeli." — yalnızca bu
  // bileşenin local state'inde tutulur, hiçbir yerde kalıcılaştırılmaz.
  const [provisionResult, setProvisionResult] = useState<SiteProvisioningResult | null>(null);
  const [siteToDelete, setSiteToDelete] = useState<string | null>(null);

  const closeWizard = () => {
    setIsAddModalOpen(false);
    setWizardStep('INFO');
    setNewSiteName('');
    setNewSiteLocation('');
    setProvisionResult(null);
  };

  const handleFinalSubmit = async () => {
    if (!newSiteName.trim()) return;
    setIsSaving(true);
    try {
      // FE-807 AC: "Yarıda bırakılan sihirbaz kayıt oluşturmamalıdır." —
      // önceki adımlar (İSİM/KONUM) yalnızca istemci state'i topluyor; TEK
      // bir POST /sites çağrısı (AUTH-204, kendi transaction'ında atomik:
      // şantiye+kullanıcı ya BİRLİKTE oluşur ya HİÇ) burada, en sonda
      // yapılıyor — ara adımlarda kısmi bir backend kaydı YOK.
      const result = await addSite(newSiteName.trim(), newSiteLocation.trim() || undefined);
      if (result) {
        setProvisionResult(result);
        setWizardStep('CREDENTIALS');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const copyCredentials = () => {
    if (!provisionResult) return;
    const text = `Kullanıcı adı: ${provisionResult.username}\nGeçici parola: ${provisionResult.temporaryPassword}`;
    navigator.clipboard?.writeText(text)
      .then(() => showToast('Kimlik bilgileri panoya kopyalandı.'))
      .catch(() => showToast('Kopyalama başarısız — elle kopyalayın.', 'error'));
  };

  const printCredentials = () => window.print();

  // Use the exact 'sites' array returned from the backend (which includes user's sites, vehicle sites, tank sites, etc.)
  const dynamicSites = useMemo(() => {
    let visibleSiteNames = sites;

    // If not manager, only see own site
    if (!isManagerMode && currentUser?.siteName) {
      visibleSiteNames = [currentUser.siteName];
    }

    return visibleSiteNames.map((siteName, index) => {
      const siteTanks = tanks.filter(t => t.siteName === siteName);
      const siteVehicles = vehicles.filter(v => v.siteName === siteName);
      // FE-807: GERÇEK konum (sites tablosundan, GET /sites/details) — önceden
      // her şantiye için sabit 'Türkiye' gösteriliyordu (AUTH-204/sihirbazın
      // kaydettiği konum HİÇ okunmuyordu). `sites` tablosunda kaydı olmayan
      // "hayalet" adlar (yalnızca araç/tank/şoförden referans edilen) için
      // dürüst bir varsayılana düşer.
      const detail = siteDetails.find(d => d.name === siteName);

      return {
        id: detail?.id || `site-dyn-${index}`,
        name: siteName,
        location: detail?.location || 'Türkiye',
        activeTanksCount: siteTanks.length,
        activeVehiclesCount: siteVehicles.length
      };
    });
  }, [sites, siteDetails, tanks, vehicles, isManagerMode, currentUser]);

  const filteredSites = dynamicSites.filter(s =>
    s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.location.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-8">

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-black font-mono text-primary uppercase tracking-[0.2em] block mb-1">
            SAHA ALTYAPISI
          </span>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase">
            ŞANTİYE YÖNETİMİ
          </h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">
              {currentCompany.name} firmasına tanımlı aktif şantiyeler, lokasyonlar ve telemetri altyapısı.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="bg-surface-container-low border-l-4 border-primary px-4 py-2.5 rounded-r-lg flex items-center gap-3">
            <Building2 className="w-5 h-5 text-primary shrink-0" />
            <div>
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-on-surface-variant block">
                TOPLAM AKTİF ŞANTİYE
              </span>
              <span className="text-lg font-black font-mono text-on-surface">
                {dynamicSites.length} Tesis
              </span>
            </div>
          </div>

          {isManagerMode && (
            <button
              data-testid="site-add-open"
              onClick={() => setIsAddModalOpen(true)}
              className="bg-primary-container text-on-primary-container hover:bg-primary font-black px-5 py-3 rounded-lg text-xs uppercase tracking-widest flex items-center gap-2 transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer shrink-0"
            >
              <PlusCircle className="w-4 h-4" />
              <span>+ Yeni Şantiye Ekle</span>
            </button>
          )}
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-surface-container-low border border-outline-variant/10 p-4 rounded-xl flex items-center gap-3">
        <Search className="w-4 h-4 text-on-surface-variant shrink-0" />
        <input
          type="text"
          placeholder="Şantiye adı veya lokasyon ara..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="bg-transparent border-none outline-none text-on-surface text-sm w-full font-mono placeholder:text-on-surface-variant/50"
        />
      </div>

      {/* Sites Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredSites.map(site => (
          <div
            key={site.id}
            data-testid="site-card"
            data-site-name={site.name}
            className="bg-surface-container-low hover:bg-surface-container-high border border-outline-variant/10 hover:border-outline-variant/30 rounded-xl p-6 space-y-4 transition-all duration-150 flex flex-col justify-between"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-black uppercase tracking-wider text-primary px-2.5 py-1 rounded bg-primary-container/10 border border-primary/20">
                    AKTİF LOKASYON
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {isManagerMode && (
                    <button
                      onClick={() => setSiteToDelete(site.name)}
                      className="p-1.5 text-red-600 hover:bg-red-500/20 rounded-lg transition-colors cursor-pointer"
                      title="Şantiyeyi Sil"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <MapPin className="w-4 h-4 text-on-surface-variant" />
                </div>
              </div>

              <div>
                <h3 className="text-lg font-black text-on-surface">{site.name}</h3>
                <p className="text-xs font-mono text-on-surface-variant mt-1">{site.location}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-4 border-t border-outline-variant/10 text-xs font-mono">
              <div className="bg-surface-container-lowest p-3 rounded-lg border border-outline-variant/20">
                <span className="text-[10px] font-black uppercase tracking-wider text-on-surface-variant block">AKTİF TANKLAR</span>
                <span className="text-base font-black text-on-surface">{site.activeTanksCount} Adet</span>
              </div>
              <div className="bg-surface-container-lowest p-3 rounded-lg border border-outline-variant/20">
                <span className="text-[10px] font-black uppercase tracking-wider text-on-surface-variant block">ATANMIŞ ARAÇLAR</span>
                <span className="text-base font-black text-primary">{site.activeVehiclesCount} Araç</span>
              </div>
            </div>

            <button
              onClick={() => setSelectedSiteFilter(site.name)}
              className="w-full mt-2 py-2.5 bg-surface-container-lowest hover:bg-surface-bright border border-outline-variant/20 text-on-surface hover:text-primary rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
            >
              Bu Şantiyeyi Filtrele →
            </button>
          </div>
        ))}

        {filteredSites.length === 0 && (
          <div className="col-span-full">
            <EmptyState
              icon="location_city"
              title={dynamicSites.length === 0 ? 'Henüz şantiye eklenmedi.' : 'Arama kriterlerine uygun şantiye bulunamadı.'}
              description={dynamicSites.length === 0 ? 'İlk şantiyenizi oluşturarak başlayın.' : undefined}
              actionLabel={dynamicSites.length === 0 ? 'İlk Şantiyenizi Oluşturun' : undefined}
              onAction={dynamicSites.length === 0 ? () => setIsAddModalOpen(true) : undefined}
              testId="sites-empty"
            />
          </div>
        )}
      </div>

      {/* MODAL: ADD NEW SITE — çok adımlı sihirbaz (FE-807) */}
      {isAddModalOpen && (
        <Modal icon="add_location_alt" title={<>
                  {wizardStep === 'CREDENTIALS' ? 'Şantiye Oluşturuldu' : 'Yeni Şantiye / Tesis Ekle'}
                </>} onClose={closeWizard}>

          {/* Adım göstergesi */}
          {wizardStep !== 'CREDENTIALS' && (
            <div className="flex items-center gap-2 text-[10px] font-mono">
              {(['INFO', 'LOCATION', 'SUMMARY'] as const).map((step, i) => (
                <React.Fragment key={step}>
                  {i > 0 && <span className="text-outline-variant">→</span>}
                  <span className={wizardStep === step ? 'text-primary font-bold' : 'text-on-surface-variant/50'}>
                    {i + 1}. {step === 'INFO' ? 'Bilgiler' : step === 'LOCATION' ? 'Konum' : 'Özet'}
                  </span>
                </React.Fragment>
              ))}
            </div>
          )}

          {wizardStep === 'INFO' && (
            <div className="space-y-4">
              <Field label="Şantiye / Tesis Adı">
                <input
                  type="text"
                  placeholder="Örn: Silivri Tesisleri, Ankara Şantiyesi"
                  data-testid="site-name-input"
                  value={newSiteName}
                  onChange={(e) => setNewSiteName(e.target.value)}
                  className={inputClass}
                  required
                  autoFocus
                />
              </Field>
              <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-end gap-3">
                <button type="button" onClick={closeWizard} className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer">
                  İptal
                </button>
                <button
                  type="button"
                  data-testid="site-wizard-next"
                  disabled={!newSiteName.trim()}
                  onClick={() => setWizardStep('LOCATION')}
                  className="px-5 py-2.5 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  İleri →
                </button>
              </div>
            </div>
          )}

          {wizardStep === 'LOCATION' && (
            <div className="space-y-4">
              <Field label="Konum / Adres">
                <input
                  type="text"
                  placeholder="Örn: Gebze OSB 4. Cadde, Kocaeli"
                  data-testid="site-location-input"
                  value={newSiteLocation}
                  onChange={(e) => setNewSiteLocation(e.target.value)}
                  className={inputClass}
                  autoFocus
                />
                <p className="text-[10px] text-on-surface-variant/70 font-mono mt-1.5">
                  Boş bırakılırsa varsayılan olarak "Türkiye" kaydedilir.
                </p>
              </Field>
              <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-between">
                <button type="button" onClick={() => setWizardStep('INFO')} className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer">
                  ← Geri
                </button>
                <button
                  type="button"
                  data-testid="site-wizard-next"
                  onClick={() => setWizardStep('SUMMARY')}
                  className="px-5 py-2.5 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all cursor-pointer"
                >
                  İleri →
                </button>
              </div>
            </div>
          )}

          {wizardStep === 'SUMMARY' && (
            <div className="space-y-4">
              <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-lg p-4 space-y-2 text-xs font-mono">
                <div className="flex justify-between"><span className="text-on-surface-variant">Şantiye Adı:</span><span className="text-on-surface font-bold">{newSiteName}</span></div>
                <div className="flex justify-between"><span className="text-on-surface-variant">Konum:</span><span className="text-on-surface font-bold">{newSiteLocation.trim() || 'Türkiye'}</span></div>
              </div>
              <p className="text-[10px] text-on-surface-variant/70 font-mono">
                Onaylarsanız şantiye VE onun şantiye yöneticisi kullanıcı hesabı tek işlemde oluşturulur; sonraki ekranda gösterilen geçici parola yalnızca BİR KEZ görüntülenebilir.
              </p>
              <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-between">
                <button type="button" onClick={() => setWizardStep('LOCATION')} disabled={isSaving} className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-40 cursor-pointer">
                  ← Geri
                </button>
                <button
                  type="button"
                  data-testid="site-save"
                  disabled={isSaving}
                  onClick={handleFinalSubmit}
                  className="px-5 py-2.5 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all disabled:opacity-60 cursor-pointer"
                >
                  {isSaving ? 'Oluşturuluyor...' : 'Şantiyeyi Kaydet'}
                </button>
              </div>
            </div>
          )}

          {wizardStep === 'CREDENTIALS' && provisionResult && (
            <div className="space-y-4" data-testid="site-credentials-panel">
              <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-[11px] text-primary font-mono leading-relaxed">
                ⚠️ Bu parola yalnızca ŞİMDİ gösterilir, bir daha görüntülenemez. Kapatmadan önce kaydedin, kopyalayın veya yazdırın.
              </div>
              <div className="print-area space-y-2 font-mono text-xs">
                <p className="hidden print:block font-bold text-sm mb-2">{currentCompany.name} — {newSiteName} Şantiye Yöneticisi Kimlik Bilgileri</p>
                <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-xl p-3">
                  <span className="text-[10px] text-on-surface-variant block mb-0.5">Kullanıcı Adı</span>
                  <span data-testid="site-manager-username" className="text-on-surface font-bold text-sm">{provisionResult.username}</span>
                </div>
                <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-xl p-3">
                  <span className="text-[10px] text-on-surface-variant block mb-0.5">Geçici Parola</span>
                  <span data-testid="site-manager-temp-password" className="text-emerald-700 font-black text-sm select-all">{provisionResult.temporaryPassword}</span>
                </div>
                <p className="text-[10px] text-on-surface-variant px-1">
                  Geçerlilik: {formatDateTime(provisionResult.passwordExpiresAt)}'e kadar — ilk girişte değiştirilmesi zorunludur.
                </p>
              </div>
              <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={printCredentials}
                  className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Yazdır</span>
                </button>
                <button
                  type="button"
                  data-testid="site-credentials-copy"
                  onClick={copyCredentials}
                  className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-primary rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  <span>Kopyala</span>
                </button>
                <button
                  type="button"
                  data-testid="site-credentials-done"
                  onClick={closeWizard}
                  className="px-5 py-2.5 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all cursor-pointer"
                >
                  Kaydettim, Kapat
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {/* MODAL: DELETE SITE CONFIRMATION */}
      {siteToDelete && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-low border border-red-500/30 rounded-2xl p-6 max-w-md w-full space-y-6 shadow-2xl">
            <div className="flex items-center gap-3 text-red-600">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-black uppercase tracking-tight">Şantiye Silme Onayı</h3>
            </div>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              <strong className="text-on-surface">{siteToDelete}</strong> şantiyesini veritabanından silmek istediğinize emin misiniz? Bu şantiyedeki araç ve tanklar "Atanmadı" durumuna getirilecektir.
            </p>
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-outline-variant/10">
              <button
                type="button"
                onClick={() => setSiteToDelete(null)}
                className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
              >
                İptal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteSite(siteToDelete);
                  setSiteToDelete(null);
                }}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-black uppercase tracking-widest transition-colors cursor-pointer"
              >
                Şantiyeyi Sil
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
