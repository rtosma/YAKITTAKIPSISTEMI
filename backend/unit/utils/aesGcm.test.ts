import { describe, expect, it } from 'vitest';
import { openAesGcm, sealAesGcm } from '../../src/utils/aesGcm';

const KEY = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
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
