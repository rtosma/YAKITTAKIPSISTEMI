import { afterEach, describe, expect, it } from 'vitest';
import i18n, { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES, t } from './index';

describe('i18n altyapısı', () => {
  afterEach(async () => {
    if (i18n.hasResourceBundle('en', 'translation')) {
      i18n.removeResourceBundle('en', 'translation');
    }
    await i18n.changeLanguage(DEFAULT_LANGUAGE);
  });

  it('locales/*.json dizininden Türkçe sözlüğü otomatik yükler', () => {
    expect(SUPPORTED_LANGUAGES).toContain('tr');
    expect(i18n.language).toBe('tr');
    expect(t('common.cancel')).toBe('İptal');
    expect(t('errors.networkTitle')).toBe('Bağlantı Hatası');
  });

  it('çoğul ifadeleri sözlük üzerinden doğru çözümler', () => {
    expect(t('common.counts.transaction', { count: 1 })).toBe('1 işlem gerçekleştirildi');
    expect(t('common.counts.transaction', { count: 5 })).toBe('5 işlem gerçekleştirildi');
    expect(t('common.counts.day', { count: 30 })).toBe('30 gün');
  });

  it('ikinci bir dil eklendiğinde kod değişikliği olmadan çeviriye geçer ve eksik anahtarda tr fallback uygular', async () => {
    i18n.addResourceBundle('en', 'translation', {
      common: {
        cancel: 'Cancel',
        counts: {
          day_one: '{{count}} day',
          day_other: '{{count}} days'
        }
      }
    });

    await i18n.changeLanguage('en');
    expect(t('common.cancel')).toBe('Cancel');
    expect(t('common.counts.day', { count: 1 })).toBe('1 day');
    expect(t('common.counts.day', { count: 7 })).toBe('7 days');
    // İngilizce sözlükte olmayan anahtar Türkçe fallback'e düşer
    expect(t('errors.networkTitle')).toBe('Bağlantı Hatası');
  });
});
