#!/usr/bin/env node
/**
 * FW-1311 — OTA imza aracı (bağımlılıksız, Node ≥ 18).
 *
 *   node firmware/tools/ota-sign.mjs keygen <gizli.pem>             anahtar çifti üret (bir kez)
 *   node firmware/tools/ota-sign.mjs pubkey <gizli.pem>             cihaza yazılacak açık anahtar (NVS yt_sec/ota_pub)
 *   node firmware/tools/ota-sign.mjs sign <gizli.pem> <imaj.bin> <donanım revizyonu> [adres] [kanal]
 *                                                                   POST /firmware-artifacts gövdesini yazdırır
 *
 * GİZLİ ANAHTAR DEPODA, SUNUCUDA VE CI'DA TUTULMAZ: çevrimdışı saklanır, yedeklenir. Ele geçiren
 * bütün sahaya imaj kurabilir; kaybedilirse cihazlar bir daha uzaktan güncellenemez.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const PROJECT = 'yakittakip_pump';
const SLOT_BYTES = 0x1c0000; // partitions.csv ota_0 / ota_1

/** esp_image_header_t (24) + esp_image_segment_header_t (8) + esp_app_desc_t — yt_ota_image_ok ile aynı konumlar. */
export function readImage(buf) {
  const text = (off) => buf.subarray(off, off + 32).toString('latin1').split('\0')[0];
  if (buf.length < 288 || buf[0] !== 0xe9 || buf.readUInt16LE(12) !== 0 || buf.readUInt32LE(32) !== 0xabcd5432) {
    throw new Error('ESP32 uygulama imajı değil');
  }
  return { version: text(48), project: text(80) };
}

/** Cihazın doğruladığı metin (yt_ota_message). */
export function otaMessage(version, hardwareRevision, sha256) {
  return `YAKITTAKIP-OTA-1\n${version}\n${hardwareRevision}\n${sha256}`;
}

export function signManifest(privateKeyPem, { version, hardwareRevision, sha256 }) {
  return crypto.sign('sha256', Buffer.from(otaMessage(version, hardwareRevision, sha256)), privateKeyPem).toString('base64');
}

export function signImage(privateKeyPem, image, hardwareRevision) {
  const { version, project } = readImage(image);
  if (project !== PROJECT) throw new Error(`başka bir projenin imajı: ${project}`);
  // Cihaz bu karakterler dışındakini reddeder (yt_ota_parse); boşluk yalnız revizyonda.
  if (!/^[\w.+:/-]{1,31}$/.test(version)) throw new Error(`geçersiz sürüm: "${version}"`);
  if (!/^[\w.+:/ -]{1,64}$/.test(hardwareRevision)) throw new Error(`geçersiz donanım revizyonu: "${hardwareRevision}"`);
  if (image.length > SLOT_BYTES) throw new Error(`imaj yuvaya sığmıyor: ${image.length} > ${SLOT_BYTES}`);
  const sha256 = crypto.createHash('sha256').update(image).digest('hex');
  return { version, hardwareRevision, sha256, signature: signManifest(privateKeyPem, { version, hardwareRevision, sha256 }) };
}

export function publicKeyHex(privateKeyPem) {
  const key = crypto.createPublicKey(privateKeyPem);
  if (key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new Error('anahtar ECDSA P-256 olmalı');
  return key.export({ type: 'spki', format: 'der' }).subarray(26).toString('hex');
}

export function generateKey() {
  return crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
}

function main([cmd, keyPath, imagePath, hardwareRevision, url, channel]) {
  if (cmd === 'keygen' && keyPath) {
    const pem = generateKey();
    fs.writeFileSync(keyPath, pem, { mode: 0o600, flag: 'wx' }); // var olan anahtarın üzerine yazılmaz
    console.log(publicKeyHex(pem));
    return;
  }
  if (cmd === 'pubkey' && keyPath) {
    console.log(publicKeyHex(fs.readFileSync(keyPath, 'utf8')));
    return;
  }
  if (cmd === 'sign' && keyPath && imagePath && hardwareRevision) {
    const manifest = signImage(fs.readFileSync(keyPath, 'utf8'), fs.readFileSync(imagePath), hardwareRevision);
    console.log(JSON.stringify({ ...manifest, channel: channel ?? 'stable', artifactUrl: url ?? 'https://…' }, null, 2));
    return;
  }
  console.error('kullanım: ota-sign.mjs keygen <gizli.pem> | pubkey <gizli.pem> | sign <gizli.pem> <imaj.bin> <donanım revizyonu> [adres] [kanal]');
  process.exit(2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(`❌ ${err.message}`);
    process.exit(1);
  }
}
