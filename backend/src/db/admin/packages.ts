import type { ModuleName } from '../../modules/moduleGate';

const DEFAULT_MODULES = {
  aiAnomaly: true,
  eInvoice: true,
  smartWarehouse: true,
  maintenanceTrack: true,
  driverScore: true,
  crossSiteAuth: true
} satisfies Record<ModuleName, boolean>; // ARCH-106: moduleGate.ts MODULE_NAMES ile birebir (eksik/fazla anahtar derlemeyi kırar)

// ============================================================================
// BILL-1701 — Firma Paketleri ve Lisans Modeli
// ============================================================================
//
// `companies.modules` (yukarıdaki DEFAULT_MODULES) TEK doğruluk kaynağıdır —
// hangi özelliğin gerçekten etkin olduğunu belirleyen odur (bkz.
// tenantDb.ts isTenantModuleEnabled). `package` yalnızca adlandırılmış bir
// ETİKET + admin bir firmanın paketini DEĞİŞTİRDİĞİNDE `modules`'a
// uygulanacak VARSAYILAN demet — paket seçmek modülleri sıfırlar, ama admin
// aynı istekte açık `modules` de gönderirse o üzerine biner (bkz.
// updateCompanyAdmin).
export type PackageTier = 'TEMEL' | 'PROFESYONEL' | 'KURUMSAL';

export const PACKAGE_TIERS: PackageTier[] = ['TEMEL', 'PROFESYONEL', 'KURUMSAL'];

export const PACKAGE_MODULE_DEFAULTS: Record<PackageTier, Record<string, boolean>> = {
  TEMEL: {
    aiAnomaly: false,
    eInvoice: false,
    smartWarehouse: false,
    maintenanceTrack: false,
    driverScore: true,
    crossSiteAuth: false
  },
  PROFESYONEL: {
    aiAnomaly: true,
    eInvoice: true,
    smartWarehouse: false,
    maintenanceTrack: true,
    driverScore: true,
    crossSiteAuth: true
  },
  KURUMSAL: DEFAULT_MODULES
};

export function isPackageTier(value: unknown): value is PackageTier {
  return typeof value === 'string' && (PACKAGE_TIERS as string[]).includes(value);
}

export const MODULE_NAMES = Object.keys(DEFAULT_MODULES) as Array<keyof typeof DEFAULT_MODULES>;

export function isModuleName(value: unknown): value is string {
  return typeof value === 'string' && (MODULE_NAMES as string[]).includes(value);
}

/**
 * BILL-1703 Kapsam: "Modül bazlı fiyatlandırma bilgisi (bilgi amaçlı,
 * tahsilat kapsam dışı)." Ticket'ın kendi Teknik Notu'nun ikinci satırıyla
 * BİREBİR tutarlı: "Tahsilat/ödeme entegrasyonu bu kapsamda değildir;
 * yalnızca lisans modeli tutulur." — bu yüzden burada gerçek bir ödeme
 * altyapısı YOK, yalnızca satış/destek ekibinin danışabileceği SABİT bir
 * fiyat kataloğu (aylık, TL, KDV hariç). Tek doğruluk kaynağı burasıdır;
 * `getModuleCatalog()` bunu PACKAGE_MODULE_DEFAULTS ile birleştirip "hangi
 * modül hangi pakette zaten dahil, hangisi ek satın alma gerektirir" bilgisini
 * de türetir — AC: "Paket seçimi ilgili modülleri otomatik açmalıdır" ile
 * AYNI tek kaynağa (PACKAGE_MODULE_DEFAULTS) dayanır, ayrı bir liste
 * TUTULMAZ (iki listenin birbirinden sapması riskini ortadan kaldırır).
 */
const MODULE_PRICING: Record<string, { label: string; monthlyPriceTRY: number }> = {
  aiAnomaly: { label: 'Yapay Zekâ Anomali Tespiti', monthlyPriceTRY: 1500 },
  eInvoice: { label: 'e-Fatura / e-İrsaliye Entegrasyonu', monthlyPriceTRY: 2000 },
  smartWarehouse: { label: 'Akıllı Depo/Envanter Yönetimi', monthlyPriceTRY: 1000 },
  maintenanceTrack: { label: 'Bakım/Muayene Takibi', monthlyPriceTRY: 750 },
  driverScore: { label: 'Şoför Performans Skorlama', monthlyPriceTRY: 500 },
  crossSiteAuth: { label: 'Çapraz Şantiye Yetkilendirme', monthlyPriceTRY: 500 }
};

export interface ModuleCatalogEntry {
  moduleName: string;
  label: string;
  monthlyPriceTRY: number;
  includedInPackages: PackageTier[];
}

/** Saf/I-O'suz — MODULE_PRICING + PACKAGE_MODULE_DEFAULTS'tan türetilir, ayrı bir DB sorgusu gerekmez. */
export function getModuleCatalog(): ModuleCatalogEntry[] {
  return MODULE_NAMES.map((moduleName) => ({
    moduleName,
    label: MODULE_PRICING[moduleName]?.label ?? moduleName,
    monthlyPriceTRY: MODULE_PRICING[moduleName]?.monthlyPriceTRY ?? 0,
    includedInPackages: PACKAGE_TIERS.filter((tier) => PACKAGE_MODULE_DEFAULTS[tier][moduleName] === true)
  }));
}
