import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

/**
 * FE-820 — Çoklu dil (i18n) altyapısı.
 *
 * AC: "İkinci bir dil eklemek yalnızca yeni bir sözlük dosyası gerektirmelidir."
 * `./locales/*.json` dosyaları derleme/test anında otomatik keşfedilir; örneğin
 * `frontend/src/i18n/locales/en.json` eklendiğinde hiçbir TypeScript dosyasına
 * dokunmadan `en` dili otomatik olarak `SUPPORTED_LANGUAGES` ve i18next
 * kaynaklarına dahil olur.
 */
const localeModules = import.meta.glob('./locales/*.json', { eager: true }) as Record<
  string,
  { default: Record<string, unknown> }
>;

const resources: Record<string, { translation: Record<string, unknown> }> = {};
for (const [filePath, mod] of Object.entries(localeModules)) {
  const match = filePath.match(/\/([^/]+)\.json$/);
  if (match) {
    resources[match[1]] = { translation: mod.default };
  }
}

export const DEFAULT_LANGUAGE = 'tr';
export const SUPPORTED_LANGUAGES = Object.keys(resources).sort();

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources,
    lng: DEFAULT_LANGUAGE,
    fallbackLng: DEFAULT_LANGUAGE,
    interpolation: {
      escapeValue: false // React zaten XSS kaçışı uygular
    },
    returnNull: false
  });
}

export const t = i18n.t.bind(i18n);
export default i18n;
