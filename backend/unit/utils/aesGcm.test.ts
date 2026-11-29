import { describe, expect, it } from 'vitest';
import { openAesGcm, sealAesGcm } from '../../src/utils/aesGcm';

// Sabit deneme anahtarı (00 11 22 … ff, iki kez) — gerçek bir sır değil; kayıtlı eski şifreli metin bununla üretildi.
const KEY = Buffer.from(Array.from({ length: 32 }, (_, i) => (i % 16) * 0x11)).toString('hex');
const OTHER_KEY = 'ff'.repeat(32);

describe('aesGcm', () => {
  it('kapat/aç gidiş-dönüş; aynı metin her seferinde farklı şifrelenir (rastgele IV)', () => {
    const a = sealAesGcm('Şoför sırrı', KEY);
    const b = sealAesGcm('Şoför sırrı', KEY);
    expect(openAesGcm(a, KEY)).toBe('Şoför sırrı');
    expect(a.equals(b)).toBe(false);
    expect(a.length).toBe(12 + 16 + Buffer.byteLength('Şoför sırrı'));
  });

  it('ortaklaştırmadan ÖNCEKİ hardwareSecretCrypto ile şifrelenmiş kayıt hâlâ açılır', () => {
    const legacy = 'F400Zg2KpxsgWuZFIQBULNB1lcV/Q0fZxpp7sw2qMnc406yGPuhzSq6ttKhKugpgS7d3HRmGp/4a1/2DoQ==';
    expect(openAesGcm(Buffer.from(legacy, 'base64'), KEY)).toBe('eski-sürümle şifrelenmiş sır');
  });

  it('değiştirilmiş veri veya yanlış anahtar reddedilir', () => {
    const sealed = sealAesGcm('gizli', KEY);
    const tampered = Buffer.from(sealed);
    tampered[tampered.length - 1] ^= 0x01;
    expect(() => openAesGcm(tampered, KEY)).toThrow();
    expect(() => openAesGcm(sealed, OTHER_KEY)).toThrow();
  });
});
