import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import tls from 'tls';
import type { AddressInfo } from 'net';
import path from 'path';
import { StringDecoder } from 'string_decoder';
import Redis from 'ioredis';
import mqtt from 'mqtt';
import { Client } from 'pg';

/**
 * FW-1307 / FW-1314 / FUEL-401 — GERÇEK firmware ile GERÇEK sunucu, donanımsız.
 *
 * ESP32 firmware'i (sdkconfig.qemu: emüle Ethernet + geliştirme konsolu) ESP32 QEMU'sunda
 * çalışır ve bu süreçte ayakta olan backend'e (QEMU kullanıcı ağında 10.0.2.2:5000) gerçek
 * HMAC imzalı isteklerle bağlanır. Kart okutma ve akışmetre palsleri seri konsoldan verilir;
 * gerisi (imza, saat eşitleme, oturum durum makinesi, heartbeat, finalize, NVS) cihaz kodudur.
 *
 * Senaryolar:
 *   A) Normal ikmal: kart → yetki → 30 L akış → akış durur → finalize → DOĞRULANDI
 *   B) İkmal ortasında güç kesintisi (QEMU anında kapatılır) → yeniden açılış → yarım oturum
 *      NVS'ten kurtarılır → finalize recoveredAfterRestart → DOĞRULAMA_BEKLIYOR; kayıp ≤ 5 L
 *   E) Çevrimdışı ikmal (FW-1309/1310): ağ kesilir (QEMU set_link) → whitelist'teki karta
 *      fail-open politikasıyla yetki → kayıt kuyruğa → aynı araca günlük sınır, bilinmeyen ve
 *      kayıp karta ret → ağ hâlâ yokken güç kesilir → açılışta kayıt ve yetki
 *      listesi yerinde → ağ gelir → sync-batch → DB'de "Çevrimdışı Senkron", DOĞRULAMA_BEKLIYOR
 *   F) Akışmetre arızası/müdahale (FW-1315): yetki var akış yok → uyarı → 30 sn'de kesme; imkânsız
 *      debi → kesme; röle kapalıyken akış ağ yokken → güç kesilir → açılışta bildirilir → alarm
 *   D) MQTT (FW_E2E_MQTT_URL verilmişse; backend aynı broker'a bağlı olmalı):
 *      presence ONLINE; portaldan kalibrasyon → cihaz uygular → HTTP ACK → sunucuda ONAYLANDI ve
 *      yeniden açılışta K korunur; ikmal sürerken kalibrasyon → NACK (DISPENSE_IN_PROGRESS);
 *      broker'dan FORCE_CUTOFF → röle kesilir, IOT-305 ack'i gelir, ikmal kaydedilir
 *   G) Güvenli OTA (FW-1311; MQTT ve FW_E2E_OTA_DIR verilmişse): gerçek dağıtım (POST /firmware-rollouts)
 *      → sahte imza: tek bayt indirilmeden ret; bozuk bayt: kurulmaz; indirme sırasında kart: indirme
 *      bırakılır, ikmal yürür, sonra yeniden denenir; sağlam imaj kurulur ve kalıcı olur; eski sürüm ret;
 *      açılışta çöken ve sunucuya ulaşamayan imajlar geri alınır — hepsinin sonucu sunucuda
 *   R) Pilli RTC (FW-1312; flash dosyası bu süreçten yazılabiliyorsa): ağ yokken doğru saatle açılış; ağla < 5 sn
 *      senkron; pil bitmiş / kaymış / yanıtsız RTC → sahte saat yok, sunucuda DEVICE_CLOCK_FAULT; RTC'ye yazılan kalıcı
 *   I) MQTT TLS (FW-1307; FW_E2E_TLS_FLASH verilmişse): cihaz gerçek EMQX'e mqtts:// ile bağlanır ve kendi kimliğiyle
 *      ONLINE olur; sertifikası doğrulanmayan sahte broker'a hiçbir MQTT baytı göndermez
 *   H) Kurulum portalı (FW-1317; FW_E2E_BLANK verilmişse): fabrikadan çıkmış cihaz → servis düğmesi →
 *      portal (sayfa, yönlendirme, durum) → hatalı form / WiFi parolası / eşleştirme kodu → süre dolunca
 *      kapanır → doğru kodla eşleştirme → yeniden açılıp gerçek ikmal → yalnızca ağ ayarı; parola ve
 *      secret hiçbir log satırında yok
 *
 * Girdiler (ortam):
 *   FW_E2E_GROUPS virgülle ayrılmış senaryo grupları: core (A–F, R), tls (I), setup (H), reset (K), ota (G); varsayılan hepsi
 *   FW_E2E_FLASH  QEMU'nun göreceği flash imajı yolu (make_e2e_image.sh çıktısı)
 *   FW_E2E_TLS_FLASH / FW_E2E_TLS_EVIL_FLASH  broker adresi mqtts://10.0.2.2:<port> olan imajlar (imaj gömülü test CA'sıyla derlenir);
 *                 FW_E2E_TLS_EVIL_PORT + FW_E2E_TLS_DIR/evil/{cert,key}.pem: sahte broker
 *   FW_E2E_BLANK  kurulmamış cihazın flash imajı (E2E_BLANK=1)
 *   FW_QEMU_CMD   qemu-system-xtensa çağrısı (ör. CI'da `docker run -i --rm --network host …`)
 *   FW_E2E_MQTT_URL  broker (test sürecinden görüldüğü haliyle, ör. mqtt://localhost:1883);
 *                    kimlik MQTT_USERNAME / MQTT_PASSWORD
 *   FW_E2E_FW_DIR    flash imajı yolları /fw/… ise (QEMU konteynerde) o dizinin bu süreçteki karşılığı: düzenek her
 *                    açılıştan önce taklit RTC kaydını imaja yazar (FW-1312)
 *   FW_E2E_OTA_DIR   make_ota_images.sh çıktıları + ota-key.pem (flash imajındaki ota_pub'ın gizli yarısı)
 */

const FLASH = process.env.FW_E2E_FLASH;
const QEMU_CMD = process.env.FW_QEMU_CMD || 'qemu-system-xtensa';
const DEVICE_ID = 'ESP32-PUMP-01';
const CARD = 'CARD-881201';
const LOST_CARD = 'CARD-KAYIP-E2E';
const MQTT_URL = process.env.FW_E2E_MQTT_URL;
const OTA_DIR = process.env.FW_E2E_OTA_DIR;
const BLANK = process.env.FW_E2E_BLANK;
const TLS_FLASH = process.env.FW_E2E_TLS_FLASH;
const PORTAL_PORT = 18080;
/** Koşturulacak senaryo grupları (CI bunları ayrı, paralel işlerde koşar; her iş kendi veritabanı + cihazıyla):
 *  core = A–F + R, tls = I, setup = H, reset = K, ota = G. Varsayılan: hepsi, bu sırayla. */
const GROUP_NAMES = ['core', 'tls', 'setup', 'reset', 'ota'] as const;
const GROUPS = new Set((process.env.FW_E2E_GROUPS || GROUP_NAMES.join(',')).split(',').map((g) => g.trim()).filter(Boolean));
for (const g of GROUPS) if (!(GROUP_NAMES as readonly string[]).includes(g)) throw new Error(`FW_E2E_GROUPS: bilinmeyen grup "${g}" (${GROUP_NAMES.join(', ')})`);
const API_URL = 'http://localhost:5000/api/v1';

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*m/g;

// FW-1312: QEMU'da DS3231 yok. Firmware (CONFIG_YT_RTC_SIM) "pilli RTC'yi" bölüm tablosu dışındaki bu
// flash adresinde 24 baytlık bir kayıttan okur/yazar (firmware/main/app_clock.c ile aynı düzen):
//   "YTRTC1" | 7 zaman kaydı (BCD, DS3231) | denetim | durum (bit7 = OSF) | dolgu | int64 LE: yazıldığı çalışma süresi (ms)
// Okunan zaman = kayıttaki zaman + (şimdiki çalışma süresi − kayıttaki çalışma süresi). Düzenek her açılıştan
// önce, kapalıyken de işleyen RTC'nin o anki değerini yazar.
const RTC_SIM_ADDR = 0x1F000;
const RTC_SIM_LEN = 24;
/** ok: doğru işleyen RTC (offsetMs kadar ileri/geri); keep: cihazın son yazdığı değer, kapalı kalınan süre kadar ilerletilmiş;
 *  lost: pil bitmiş (OSF, 2000-01-01); absent: modül yanıt vermiyor (kayıt yok). */
type RtcSpec = { kind: 'ok' | 'keep'; offsetMs?: number } | { kind: 'lost' | 'absent' };
const FW_DIR = process.env.FW_E2E_FW_DIR;
/** QEMU'nun gördüğü yol (CI'da konteynerdeki /fw/…) → bu sürecin yazabileceği yol. */
const hostPath = (p: string) => (FW_DIR && p.startsWith('/fw/') ? path.join(FW_DIR, p.slice(4)) : p);
let lastCut: { wallMs: number; uptimeMs: number } | null = null;
/** QEMU'yu başlatma ile cihazın çalışma süresinin saymaya başlaması arasındaki gecikme (CI'da `docker run` + QEMU
 *  açılışı, ~2–3 sn). Kayıt yazılırken çalışma süresi 0 sayılırsa taklit RTC bu kadar geri kalır ve firmware'in 2 sn'lik
 *  kayma eşiğini aşabilir; her açılışta ilk log satırından ölçülür, sonraki RTC yazımında telafi edilir. */
let bootLagMs = 0;

function rtcRegs(epochS: number): Buffer {
  const bcd = (v: number) => ((Math.floor(v / 10) << 4) | (v % 10));
  const d = new Date(epochS * 1000);
  const y = d.getUTCFullYear();
  return Buffer.from([bcd(d.getUTCSeconds()), bcd(d.getUTCMinutes()), bcd(d.getUTCHours()), ((d.getUTCDay() + 6) % 7) + 1,
    bcd(d.getUTCDate()), bcd(d.getUTCMonth() + 1) | (y >= 2100 ? 0x80 : 0), bcd(y % 100)]);
}

/** RTC kaydını açılıştan önce flash dosyasına yazar. Dosya bu süreçten yazılamıyorsa false (taklit kullanılamaz). */
function writeRtc(flash: string, spec: RtcSpec): boolean {
  let fd: number;
  try {
    fd = fs.openSync(hostPath(flash), 'r+');
  } catch {
    return false;
  }
  try {
    const rec = Buffer.alloc(RTC_SIM_LEN);
    if (spec.kind === 'keep') {
      // Cihazın yazdığı (zaman, çalışma süresi) çiftini koru; çalışma süresini, kesintiye kadar işleyen ve kapalıyken
      // geçen süre kadar geri çek: yeni açılışta okunan = yazılan zaman + o andan bu yana geçen gerçek süre.
      fs.readSync(fd, rec, 0, RTC_SIM_LEN, RTC_SIM_ADDR);
      if (rec.subarray(0, 6).toString('latin1') !== 'YTRTC1' || !lastCut) throw new Error('korunacak RTC kaydı yok');
      const up = Number(rec.readBigInt64LE(16));
      rec.writeBigInt64LE(BigInt(up - lastCut.uptimeMs - (Date.now() - lastCut.wallMs) - bootLagMs - (spec.offsetMs ?? 0)), 16);
    } else if (spec.kind === 'absent') {
      rec.fill(0xff); // silinmiş flash: I2C'de yanıt yok gibi
    } else {
      rec.write('YTRTC1', 0, 'latin1');
      const ms = spec.kind === 'ok' ? Date.now() + (spec.offsetMs ?? 0) : Date.UTC(2000, 0, 1);
      rtcRegs(Math.floor(ms / 1000)).copy(rec, 6);
      rec[14] = spec.kind === 'lost' ? 0x80 : 0;
      // Açılıştan önce yazıldı: saniyenin içindeki konum korunur, çalışma süresi QEMU'nun açılış gecikmesi kadar sonra başlar.
      rec.writeBigInt64LE(BigInt(-(ms % 1000) - bootLagMs), 16);
    }
    fs.writeSync(fd, rec, 0, RTC_SIM_LEN, RTC_SIM_ADDR);
    return true;
  } finally {
    fs.closeSync(fd);
  }
}

class Device {
  private proc: ChildProcessWithoutNullStreams;
  private lines: string[] = [];
  private cursor = 0;
  private exited = false;
  private uptime = { ms: 0, at: Date.now() }; // son log satırındaki çalışma süresi ve geldiği an

  constructor(label: string, flash = FLASH, nic = '', rtc: RtcSpec = { kind: 'ok' }) {
    if (!writeRtc(flash as string, rtc) && rtc.kind !== 'ok') throw new Error(`RTC kaydı yazılamadı: ${hostPath(flash as string)}`);
    const args = `-nographic -machine esp32 -m 4M -drive file=${flash},if=mtd,format=raw -nic user,model=open_eth,id=n0${nic}`;
    const spawnedAt = Date.now();
    let lagMeasured = false;
    this.proc = spawn('bash', ['-c', `${QEMU_CMD} ${args}`], { stdio: ['pipe', 'pipe', 'pipe'] });
    // Çok baytlı UTF-8 karakterler (ğ, ş, ı…) parçalar arasında bölünebilir: akış çözücü şart.
    const decoder = new StringDecoder('utf8');
    let buf = '';
    const onData = (chunk: Buffer) => {
      buf += decoder.write(chunk);
      let i: number;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).replace(ANSI, '').replace(/\r$/, '');
        buf = buf.slice(i + 1);
        this.lines.push(line);
        const up = line.match(/^[IWE] \((\d+)\) /);
        if (up) {
          this.uptime = { ms: Number(up[1]), at: Date.now() };
          if (!lagMeasured) {
            lagMeasured = true;
            bootLagMs = Math.max(0, this.uptime.at - spawnedAt - this.uptime.ms);
          }
        }
        if (/yakittakip|yt_net|yt_http|konsol|cevrimdisi|ekran|ariza|\) ota:|kurulum|portal|yt_mqtt|\) saat:|Guru|abort|task_wdt|Backtrace:|EXCVADDR|^PC  |rst:0x|boot: (Loaded app|Partition|OTA)/.test(line)) console.log(`   [${label}] ${line}`);
      }
    };
    this.proc.stdout.on('data', onData);
    this.proc.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk));
    this.proc.on('exit', () => { this.exited = true; });
  }

  /** Şimdiye kadarki TÜM satırlarda ara (sıra önemsizse — ör. arka planda bağlanan MQTT). */
  async seen(re: RegExp, timeoutMs: number): Promise<RegExpMatchArray> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      for (const line of this.lines) {
        const m = line.match(re);
        if (m) return m;
      }
      if (this.exited) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`${timeoutMs / 1000} sn içinde görülmedi: ${re}`);
  }

  /** Çökmenin beklendiği yerde: eşleşen satıra kadar her şeyi (çökme çıktısı dahil) atlar. */
  async skipTo(re: RegExp, timeoutMs: number): Promise<RegExpMatchArray> {
    const deadline = Date.now() + timeoutMs;
    for (; Date.now() < deadline; await new Promise((r) => setTimeout(r, 100))) {
      for (; this.cursor < this.lines.length; this.cursor++) {
        const m = this.lines[this.cursor].match(re);
        if (m) {
          this.cursor++;
          return m;
        }
      }
      if (this.exited) break;
    }
    throw new Error(`${timeoutMs / 1000} sn içinde gelmedi: ${re}`);
  }

  /** Bir sonraki eşleşen satırı bekler (daha önce okunanlar atlanır). */
  async waitFor(re: RegExp, timeoutMs: number): Promise<RegExpMatchArray> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      for (; this.cursor < this.lines.length; this.cursor++) {
        if (/Guru Meditation|abort\(\)|task_wdt: Task watchdog/.test(this.lines[this.cursor])) {
          throw new Error(`firmware çöktü: ${this.lines[this.cursor]}`);
        }
        const m = this.lines[this.cursor].match(re);
        if (m) {
          this.cursor++;
          return m;
        }
      }
      if (this.exited) throw new Error(`QEMU kapandı, beklenen: ${re}`);
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`${timeoutMs / 1000} sn içinde gelmedi: ${re}`);
  }

  /** Operatör ekranında bu mesaj gösterildi mi (FW-1316; "ekran: KİMLİK: satır | satır …"). */
  async screen(re: RegExp): Promise<string | null> {
    return this.seen(new RegExp(`ekran: ${re.source}`), 5000).then((m) => m.input ?? '', () => null);
  }

  /** Yeni karta hazır olana kadar bekler (log sırasına bağlı kalmadan durumu sorar). */
  async idle(timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      this.send('durum');
      const st = await this.waitFor(/durum: (\w+),/, 5000);
      if (st[1] === 'IDLE') return;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(`${timeoutMs / 1000} sn içinde boşa dönmedi`);
  }

  /** Şimdiye kadarki herhangi bir satırda geçiyor mu (sızıntı denetimi). */
  logged(text: string): boolean {
    return this.lines.some((l) => l.includes(text));
  }

  send(line: string): void {
    this.proc.stdin.write(`${line}\n`);
  }

  /** Ağ kablosu çekildi / takıldı: QEMU monitöründen (Ctrl-A c) set_link. Sunucu ayakta kalır. */
  setLink(up: boolean): void {
    this.proc.stdin.write(`\x01c`);
    this.proc.stdin.write(`set_link n0 ${up ? 'on' : 'off'}\n`);
    this.proc.stdin.write(`\x01c`);
  }

  /** Güç kesintisi: QEMU'yu anında kapat (Ctrl-A x). Flash'a yazılmış olan kalır. */
  async powerCut(): Promise<void> {
    if (this.exited) return;
    lastCut = { wallMs: Date.now(), uptimeMs: this.uptime.ms + (Date.now() - this.uptime.at) };
    this.proc.stdin.write('\x01x');
    const deadline = Date.now() + 10000;
    while (!this.exited && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
    if (!this.exited) this.proc.kill('SIGKILL');
  }
}

async function run() {
  console.log('===========================================================');
  console.log('🔌 [FW-1307/FW-1314] FIRMWARE (QEMU) ↔ BACKEND UÇTAN UCA TESTİ');
  console.log('===========================================================\n');

  if (!FLASH) {
    console.error('FW_E2E_FLASH tanımlı değil (firmware/test/qemu/make_e2e_image.sh çıktısı).');
    process.exit(1);
  }

  let passed = 0;
  let total = 0;
  function check(name: string, condition: boolean, detail: string) {
    total++;
    if (condition) {
      console.log(`✅ [PASS] ${name}\n   ${detail}\n`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${name}\n   ${detail}\n`);
    }
  }

  const db = new Client({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || 'postgres',
    database: process.env.POSTGRES_DB || 'yakittakip_db'
  });
  await db.connect();

  // Ön koşul (test_fuel401 ile aynı): kart sahibinin aracı ata; tank seviyesini sonra geri koy.
  await db.query(`UPDATE vehicles SET assigned_driver_name = 'Ahmet Yılmaz' WHERE id = 'veh-1'`);
  const tankBefore = await db.query(`SELECT current_level_liters FROM tanks WHERE id = 'tank-gebze-1'`);
  const levelBefore = Number(tankBefore.rows[0].current_level_liters);
  const keys: string[] = [];
  const calibrationIds: string[] = [];
  const offlineSeqs: number[] = [];
  let dev: Device | null = null;
  // Kayıp kart cihazın açılışta çekeceği kara listeye girsin (FW-1310: denylist whitelist'ten önce).
  const token = await ownerToken();
  await api('POST', `/rfid-cards/${LOST_CARD}/block`, { status: 'LOST', reason: 'QEMU uçtan uca test' }, token);
  await db.query('UPDATE hardware_devices SET k_factor = 450 WHERE device_id = $1', [DEVICE_ID]);

  const txOf = async (sessionId: string) => {
    const r = await db.query('SELECT amount_liters, verification_status FROM transactions WHERE idempotency_key = $1',
      [`${DEVICE_ID}:${sessionId}`]);
    return r.rows;
  };

  try {
    if (GROUPS.has('core')) {
      // === A) Normal ikmal ===
      dev = new Device('A');
      await dev.waitFor(/HMAC öz-testi geçti/, 30000);
      await dev.waitFor(/ağ hazır, IP/, 30000);
      dev.send(`kart ${CARD}`);
      const authA = await dev.waitFor(/yetki verildi: oturum (\S+),/, 30000);
      const sessionA = authA[1];
      keys.push(`${DEVICE_ID}:${sessionA}`);
      check('A1: Kart okutuldu, cihaz HMAC imzalı request-auth ile yetki aldı', !!sessionA, `oturum=${sessionA}`);

      dev.send('akis 30 120'); // 30 L, 120 L/dk → 15 sn
      const endA = await dev.waitFor(/ikmal bitti \((\w+)\), ([\d.]+) L/, 60000);
      check('A2: Akış durunca cihaz ikmali kendisi bitirdi (FLOW_STOPPED, 30 L)',
        endA[1] === 'FLOW_STOPPED' && Math.abs(Number(endA[2]) - 30) < 0.01, `sebep=${endA[1]}, litre=${endA[2]}`);

      const savedA = await dev.waitFor(/ikmal kaydedildi: oturum (\S+), ([\d.]+) L, (\S+)/, 30000);
      check('A3: Finalize kabul edildi — sunucu 30 L, DOĞRULANDI döndü',
        savedA[1] === sessionA && Number(savedA[2]) === 30 && savedA[3] === 'DOĞRULANDI',
        `oturum=${savedA[1]}, litre=${savedA[2]}, durum=${savedA[3]}`);

      const rowsA = await txOf(sessionA);
      check('A4: Veritabanında TEK kayıt, 30 L, DOĞRULANDI (idempotency anahtarı cihazın)',
        rowsA.length === 1 && Number(rowsA[0].amount_liters) === 30 && rowsA[0].verification_status === 'DOĞRULANDI',
        JSON.stringify(rowsA));

      const shown = [
        await dev.screen(/KART_OKUNDU: Kart okundu \|/),
        await dev.screen(/YETKI_VERILDI: Yetki verildi \| 34 CTP 82 \| En çok \d+ L \| Pompayı açın/),
        await dev.screen(/AKIS: İkmal sürüyor \| /),
        await dev.screen(/TAMAMLANDI: İkmal bitti \| 30\.0 L \| İyi çalışmalar/)
      ];
      check('A5: FW-1316 — ekran akışı: kart okundu → plaka ve sınır → akış → bitti (30.0 L)', shown.every(Boolean),
        shown.map((l) => l?.replace(/^.*ekran: /, '') ?? 'YOK').join(' → '));

      // === B) İkmal ortasında güç kesintisi ===
      await dev.waitFor(/yeni karta hazır/, 10000); // sonuç ekranı (3 sn) bitti
      dev.send(`kart ${CARD}`);
      const authB = await dev.waitFor(/yetki verildi: oturum (\S+),/, 30000);
      const sessionB = authB[1];
      keys.push(`${DEVICE_ID}:${sessionB}`);
      dev.send('akis 100 120'); // 2 L/sn
      await new Promise((r) => setTimeout(r, 9000));
      dev.send('durum');
      const st = await dev.waitFor(/durum: PUMPING, totalizatör [\d.]+ L, ikmal ([\d.]+) L/, 5000);
      const litersAtCut = Number(st[1]);
      await dev.powerCut();
      check('B1: İkmal sürerken güç kesildi', litersAtCut > 6, `kesinti anında ${litersAtCut} L akmıştı`);

      dev = new Device('B');
      const rec = await dev.waitFor(/oturum (\S+) kurtarıldı/, 30000);
      check('B2: Açılışta yarım oturum NVS\'ten kurtarıldı', rec[1] === sessionB, `kurtarılan=${rec[1]}, beklenen=${sessionB}`);

      const savedB = await dev.waitFor(/ikmal kaydedildi: oturum (\S+), ([\d.]+) L, (\S+)/, 60000);
      const recovered = Number(savedB[2]);
      check('B3: Kurtarılan ikmal recoveredAfterRestart ile kaydedildi → DOĞRULAMA_BEKLIYOR',
        savedB[1] === sessionB && savedB[3] === 'DOĞRULAMA_BEKLIYOR', `oturum=${savedB[1]}, durum=${savedB[3]}`);
      // "durum" okuması ile kesinti arasında ~1 sn daha akar (2 L/sn); arada bir commit olabilir.
      check('B4: FW-1314 AC — güç kesintisinde kayıp en fazla 5 L',
        recovered <= litersAtCut + 2.0 && litersAtCut - recovered <= 5.0,
        `kesinti anında ${litersAtCut} L, kaydedilen ${recovered} L, kayıp ${(litersAtCut - recovered).toFixed(3)} L`);

      const rowsB = await txOf(sessionB);
      check('B5: Veritabanında TEK kayıt, operatör onayı bekliyor',
        rowsB.length === 1 && rowsB[0].verification_status === 'DOĞRULAMA_BEKLIYOR', JSON.stringify(rowsB));

      // Kayıt silinmiş olmalı: bir sonraki açılışta kurtarılacak oturum yok.
      await new Promise((r) => setTimeout(r, 1500));
      await dev.powerCut();
      dev = new Device('C');
      await dev.waitFor(/K-faktörü [\d.]+ pals\/L, totalizatör ([\d.]+) L/, 30000);
      await dev.waitFor(/ağ hazır, IP/, 30000);
      dev.send('durum');
      const idle = await dev.waitFor(/durum: (\w+),/, 5000);
      check('C1: Finalize sonrası oturum kaydı silindi — yeni açılış boşta (IDLE)', idle[1] === 'IDLE', `durum=${idle[1]}`);

      if (MQTT_URL) dev = await mqttScenarios(dev, db, check, keys, calibrationIds);

      // === E) Çevrimdışı ikmal ===
      // Liste açılışta (çevrimiçiyken) sunucudan çekilir; kart 881201 → 34 CTP 82 (veh-1 atandı).
      await dev.seen(/çevrimdışı listeler (güncellendi|doğrulandı \(değişmedi\)): (\d+) kart/, 60000);
      await dev.waitFor(/yeni karta hazır|ağ hazır, IP/, 20000).catch(() => undefined);
      dev.setLink(false);
      dev.send(`kart ${CARD}`);
      const off = await dev.waitFor(/ÇEVRİMDIŞI yetki: (.+?) \/ .*en fazla (\d+) L/, 40000);
      check('E1: Ağ yokken whitelist\'teki karta fail-open politikasıyla çevrimdışı yetki verildi',
        off[1] === '34 CTP 82' && Number(off[2]) === 200, `plaka=${off[1]}, sınır=${off[2]} L`);
      dev.send('akis 20 120');
      const q = await dev.waitFor(/çevrimdışı ikmal kuyruğa yazıldı: sıra (\d+), (.+?), ([\d.]+) L/, 60000);
      const seq = Number(q[1]);
      check('E2: Çevrimdışı ikmal bitince kayıt kuyruğa yazıldı (20 L)', Number(q[3]) === 20 && q[2] === '34 CTP 82',
        `sıra=${q[1]}, plaka=${q[2]}, litre=${q[3]}`);
      await dev.waitFor(/yeni karta hazır/, 10000);
      dev.send(`kart ${CARD}`);
      const daily = await dev.waitFor(/çevrimdışı yetki reddedildi: (\w+)/, 40000);
      check('E3: Aynı araca aynı gün ikinci çevrimdışı alım reddedildi (günde 1)', daily[1] === 'DAILY_LIMIT', `sebep=${daily[1]}`);
      await dev.waitFor(/yeni karta hazır/, 10000);
      dev.send('kart DEADBEEF');
      const unknown = await dev.waitFor(/çevrimdışı yetki reddedildi: (\w+)/, 40000);
      check('E4: Listede olmayan kart çevrimdışıyken reddedildi', unknown[1] === 'NOT_WHITELISTED', `sebep=${unknown[1]}`);

      await dev.waitFor(/yeni karta hazır/, 10000);
      dev.send(`kart ${LOST_CARD}`);
      const lost = await dev.waitFor(/çevrimdışı yetki reddedildi: (\w+)/, 40000);
      check('E5: Kayıp kart çevrimdışıyken de reddedildi (kara liste)', lost[1] === 'RFID_CARD_BLOCKED', `sebep=${lost[1]}`);

      const offShown = [
        await dev.screen(/OFFLINE: ÇEVRİMDIŞI MOD \| Sınırlı yetki \| Limit: 200 L/),
        await dev.screen(/CONNECTION_LOST: Bağlantı koptu \| Kayıt cihazda \| saklanıyor/),
        await dev.screen(/OFFLINE_DAILY_LIMIT: Çevrimdışı mod: \| günlük limit \| doldu/),
        await dev.screen(/OFFLINE_CARD_UNKNOWN: Çevrimdışı: kart \| önbellekte yok/),
        await dev.screen(/RFID_CARD_BLOCKED: Kart bloke \|/)
      ];
      check('E5b: FW-1316 — çevrimdışı yetki ve ret sebepleri ekranda (limit, saklanan kayıt, günlük sınır, kart yok, bloke)',
        offShown.every(Boolean), offShown.map((l) => l?.replace(/^.*ekran: /, '') ?? 'YOK').join(' → '));

      // Ağ hâlâ yokken güç kesilir: kayıt yalnızca sunucu onayından sonra silinir.
      await dev.powerCut();
      dev = new Device('E');
      dev.setLink(false);
      const boot = await dev.waitFor(/kuyruk: (\d+) bekleyen, (\d+) park/, 30000);
      const bootList = await dev.waitFor(/yetki listesi: (\d+) kart, (\d+) kara liste/, 5000);
      check('E6: Güç kesintisinden sonra kayıt kuyrukta, yetki listesi yerinde (ağ yokken)',
        boot[1] === '1' && Number(bootList[1]) >= 1 && Number(bootList[2]) >= 1,
        `bekleyen=${boot[1]}, liste=${bootList[1]} kart / ${bootList[2]} kara liste`);

      dev.setLink(true);
      const synced = await dev.waitFor(/senkron: (\d+) kayıt sunucuya ulaştı, (\d+) park, (\d+) bekliyor/, 180000);
      check('E7: Ağ gelince kuyruk sync-batch ile gönderildi, kuyruk boşaldı', Number(synced[1]) >= 1 && synced[3] === '0',
        `ulaşan=${synced[1]}, park=${synced[2]}, bekleyen=${synced[3]}`);
      const tx = await db.query(
        `SELECT amount_liters, type, verification_status, vehicle_plate FROM transactions WHERE device_id = $1 AND local_sequence_id = $2`,
        [DEVICE_ID, seq]);
      offlineSeqs.push(seq);
      check('E8: Veritabanında TEK kayıt: Çevrimdışı Senkron, DOĞRULAMA_BEKLIYOR, 20 L, doğru plaka',
        tx.rows.length === 1 && Number(tx.rows[0].amount_liters) === 20 && tx.rows[0].type === 'Çevrimdışı Senkron' &&
          tx.rows[0].verification_status === 'DOĞRULAMA_BEKLIYOR' && tx.rows[0].vehicle_plate === '34 CTP 82',
        JSON.stringify(tx.rows));

      // === F) Akışmetre arızası / müdahale (FW-1315) ===
      const alarmOf = async (key: string) => (await db.query(
        `SELECT severity, category, event_count FROM alarms WHERE tenant_id = 'comp-camsa' AND alarm_key = $1`, [`${key}:${DEVICE_ID}`])).rows[0];
      dev.send(`kart ${CARD}`);
      const authNf = await dev.waitFor(/yetki verildi: oturum (\S+),/, 30000);
      keys.push(`${DEVICE_ID}:${authNf[1]}`);
      const nf = await dev.waitFor(/AKIŞ YOK: röle (\d+) sn'dir açık/, 60000);
      const nfEnd = await dev.waitFor(/ikmal bitti \((\w+)\), ([\d.]+) L/, 5000);
      dev.send('durum');
      const nfRelay = await dev.waitFor(/durum: .*röle (\S+),/, 5000);
      check('F1: FW-1315 AC — röle açık, sayaçtan pals yok: 30 sn sonunda kesildi',
        nf[1] === '30' && nfEnd[1] === 'NO_FLOW_STARTED' && nfRelay[1] === 'KAPALI', `sebep=${nfEnd[1]}, röle=${nfRelay[1]}`);
      const nfShown = [await dev.screen(/NO_FLOW_WARNING: Akış başlamadı \| Tabancayı açın/), await dev.screen(/FLOW_FAULT: Akış yok \| Pompa durdu/)];
      await dev.waitFor(/arıza sunucuya bildirildi: NO_FLOW/, 30000);
      const nfAlarm = await alarmOf('FLOW_METER_FAULT:NO_FLOW');
      check('F2: Önce ekranda uyarı, sonra kesme; olay sunucuda alarm (WARNING)', nfShown.every(Boolean) && nfAlarm?.severity === 'WARNING',
        `${JSON.stringify(nfAlarm)} ekran=${nfShown.map(Boolean)}`);

      await dev.idle(60000);
      dev.send(`kart ${CARD}`);
      const authOr = await dev.waitFor(/yetki verildi: oturum (\S+),/, 30000);
      keys.push(`${DEVICE_ID}:${authOr[1]}`);
      dev.send('akis 200 2000');
      const or = await dev.waitFor(/İMKÂNSIZ DEBİ: (\d+) L\/dk/, 30000);
      const orEnd = await dev.waitFor(/ikmal bitti \((\w+)\), ([\d.]+) L/, 5000);
      await dev.waitFor(/arıza sunucuya bildirildi: FLOW_RATE_IMPLAUSIBLE/, 30000);
      const orAlarm = await alarmOf('FLOW_METER_FAULT:RATE');
      check('F3: İmkânsız debi kesildi (METER_FAULT), sunucuda CRITICAL alarm',
        Number(or[1]) > 300 && orEnd[1] === 'METER_FAULT' && Number(orEnd[2]) < 200 && orAlarm?.severity === 'CRITICAL',
        `debi=${or[1]}, sebep=${orEnd[1]}, litre=${orEnd[2]}, alarm=${JSON.stringify(orAlarm)}`);
      // Kayıt ile arıza bildirimi hangi sırayla gelirse gelsin.
      const orSaved = await dev.seen(new RegExp(`ikmal kaydedildi: oturum ${authOr[1]}, ([\\d.]+) L, (\\S+)`), 30000);
      check('F4: Kesilen ikmal ölçülen litreyle kaydedildi, ölçüm güvenilmez → DOĞRULAMA_BEKLIYOR',
        Number(orSaved[1]) === Number(Number(orEnd[2]).toFixed(2)) && orSaved[2] === 'DOĞRULAMA_BEKLIYOR', `litre=${orSaved[1]}, durum=${orSaved[2]}`);

      await dev.idle(60000);
      dev.setLink(false);
      dev.send('kacak 2 30');
      const leak = await dev.waitFor(/İZİNSİZ AKIŞ: röle kapalıyken ([\d.]+) L/, 10000);
      const leakShown = await dev.screen(/UNEXPECTED_FLOW: İzinsiz akış! \| Pompa kapalıyken \| yakıt akıyor/);
      check('F5: FW-1315 AC — röle kapalıyken akış anında alarm verdi (ilk 0,1 L içinde), ekranda', Number(leak[1]) <= 0.1 && !!leakShown,
        `litre=${leak[1]}`);
      await dev.powerCut();
      dev = new Device('F');
      const pend = await dev.waitFor(/bildirilmemiş arıza: (\w+) \((\d+)\)/, 30000);
      await dev.waitFor(/arıza sunucuya bildirildi: UNEXPECTED_FLOW/, 60000);
      const leakAlarm = await alarmOf('UNAUTHORIZED_FLOW');
      check('F6: Ağ ve güç kesilse de iz kaybolmadı: açılışta bildirildi, sunucuda CRITICAL alarm',
        pend[1] === 'UNEXPECTED_FLOW' && leakAlarm?.severity === 'CRITICAL' && leakAlarm.category === 'UNAUTHORIZED_FLOW', JSON.stringify(leakAlarm));

      // === R) Pilli RTC (FW-1312) ===
      // FW_E2E_FW_DIR verildiyse (CI) R zorunlu: sessizce atlanmasın.
      if (canWrite(FLASH)) dev = await rtcScenarios(dev, db, check);
      else if (FW_DIR) throw new Error(`RTC taklidi için ${hostPath(FLASH)} yazılabilir olmalı`);
      else console.warn(`⚠️  R atlandı: ${hostPath(FLASH)} bu süreçten yazılamıyor (FW_E2E_FW_DIR?)\n`);
    }

    if (TLS_FLASH && GROUPS.has('tls')) {
      if (dev) await dev.powerCut();
      dev = null;
      await tlsScenarios(check, (d) => { dev = d; });
      if (dev) await (dev as Device).powerCut();
      dev = new Device('F1');
      await dev.waitFor(/ağ hazır, IP/, 30000);
    }

    if (BLANK && GROUPS.has('setup')) {
      if (dev) await dev.powerCut();
      dev = null;
      await setupScenarios(db, check, keys, (d) => { dev = d; });
      if (dev) await (dev as Device).powerCut();
      dev = new Device('F2');
      await dev.waitFor(/ağ hazır, IP/, 30000);
    }

    if (GROUPS.has('reset')) {
      if (dev) await dev.powerCut();
      dev = new Device('K');
      await dev.waitFor(/ağ hazır, IP/, 30000);
      dev = await resetScenarios(dev, db, check, keys);
    }

    if (MQTT_URL && OTA_DIR && GROUPS.has('ota')) {
      if (!dev) {
        dev = new Device('G0');
        await dev.waitFor(/ağ hazır, IP/, 30000);
      }
      await otaScenarios(dev, db, check, keys, (d) => { dev = d; });
    }
  } finally {
    if (dev) await dev.powerCut();
    if (keys.length) await db.query('DELETE FROM transactions WHERE idempotency_key = ANY($1)', [keys]);
    if (offlineSeqs.length) {
      await db.query('DELETE FROM transactions WHERE device_id = $1 AND local_sequence_id = ANY($2)', [DEVICE_ID, offlineSeqs]);
    }
    const faultCats = ['FLOW_METER_FAULT', 'UNAUTHORIZED_FLOW', 'DEVICE_CLOCK_FAULT', 'DEVICE_RESET'];
    await db.query('DELETE FROM alarm_events WHERE alarm_id IN (SELECT id FROM alarms WHERE subject_id = $1 AND category = ANY($2))', [DEVICE_ID, faultCats]);
    await db.query('DELETE FROM alarms WHERE subject_id = $1 AND category = ANY($2)', [DEVICE_ID, faultCats]);
    await api('POST', `/rfid-cards/${LOST_CARD}/unblock`, undefined, token).catch(() => undefined);
    await db.query(`UPDATE tanks SET current_level_liters = $1, status = 'GÜVENLİ' WHERE id = 'tank-gebze-1'`, [levelBefore]);
    await db.query(`UPDATE vehicles SET assigned_driver_name = NULL WHERE id = 'veh-1'`);
    if (calibrationIds.length) {
      await db.query('DELETE FROM calibration_commands WHERE id = ANY($1)', [calibrationIds]).catch(() => undefined);
    }
    await db.query('UPDATE hardware_devices SET k_factor = 450 WHERE device_id = $1', [DEVICE_ID]);
    await db.end();
  }

  console.log('===========================================================');
  console.log(`📊 TEST SONUÇLARI: ${passed} / ${total} TEST BAŞARILI`);
  console.log('===========================================================');
  if (passed !== total) process.exit(1);
}

type Check = (name: string, condition: boolean, detail: string) => void;

function canWrite(flash: string): boolean {
  try {
    fs.accessSync(hostPath(flash), fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** Cihaz saati: kaynak (yok / RTC / ağ) ve bu sürecin saatine göre fark (ms; + = cihaz ileride). */
async function deviceClock(dev: Device): Promise<{ trusted: boolean; source: string; skewMs: number | null }> {
  dev.send('durum');
  const m = await dev.waitFor(/durum: .*saat (eşit|eşit değil) \((\S+), (\S+)\)/, 5000);
  const t = Date.parse(m[3]);
  return { trusted: m[1] === 'eşit', source: m[2], skewMs: Number.isNaN(t) ? null : t - Date.now() };
}

/** Ağ yokken çevrimdışı karar saat ister: listede olmayan kart saat güvenilirse NOT_WHITELISTED, değilse
 *  CLOCK_UNTRUSTED ile reddedilir (yt_failopen: saat denetimi listeden önce). Yan etkisiz yoklama. */
async function offlineVerdict(dev: Device): Promise<string> {
  dev.send('kart DEADBEEF');
  const r = await dev.waitFor(/çevrimdışı yetki reddedildi: (\w+)/, 40000);
  await dev.waitFor(/yeni karta hazır/, 15000);
  return r[1];
}

/**
 * R) FW-1312 — pilli RTC. QEMU'da DS3231 yerine flash kaydı (bkz. writeRtc). Sırayla:
 *   R1 ağ yokken açılış, RTC sağlam → saat RTC'den, doğru; çevrimdışı karar saat bekletmez       (AC: doğru zamanla açılış)
 *   R2 ağ gelir → saat ağca doğrulanır, sapma < 5 sn, kayma arızası yok                         (AC: < 5 sn senkron)
 *   R3 pil bitmiş (OSF) → sahte saat kurulmaz, çevrimdışı yetki yok; ağ gelince RTC onarılır, sunucuda alarm (AC: arıza raporu)
 *   R4 cihazın RTC'ye yazdığı değerle ağ yokken açılış → saat doğru (yazma gerçekten RTC'ye ulaşmış)
 *   R5 RTC 60 sn ileri kaymış → ağ gelince RTC_DRIFT (kayma ms'si sunucuda), saat ve RTC düzeltilir. (Geri kayma son
 *      doğrulanmış zamanın gerisine düşerse akla aykırı sayılır → RTC_INVALID_TIME; o yol R3 ile aynı.)
 *   R6 RTC yanıt vermiyor → RTC_NOT_RESPONDING alarmı; saat ağdan
 */
async function rtcScenarios(dev: Device, db: Client, check: Check): Promise<Device> {
  const alarm = async (key: string) => (await db.query(
    `SELECT id, severity, category FROM alarms WHERE tenant_id = 'comp-camsa' AND alarm_key = $1`, [`DEVICE_CLOCK_FAULT:${key}:${DEVICE_ID}`])).rows[0];
  const networkClock = async (d: Device) => {
    for (const deadline = Date.now() + 90000; Date.now() < deadline; await new Promise((r) => setTimeout(r, 1000))) {
      const c = await deviceClock(d);
      if (c.source === 'ağ') return c;
    }
    throw new Error('90 sn içinde saat ağca doğrulanmadı');
  };
  const ms = (v: number | null) => (v === null ? '?' : `${v > 0 ? '+' : ''}${v} ms`);

  await dev.powerCut();
  dev = new Device('R1');
  dev.setLink(false);
  const fromRtc = await dev.waitFor(/saat RTC'den kuruldu: (\S+)/, 30000);
  await dev.waitFor(/yetki listesi: \d+ kart/, 15000);
  const c1 = await deviceClock(dev);
  const v1 = await offlineVerdict(dev);
  check('R1: FW-1312 AC — güç kesintisinden sonra ağ yokken doğru saatle açıldı (RTC); çevrimdışı karar saat beklemedi',
    c1.source === 'RTC' && c1.skewMs !== null && Math.abs(c1.skewMs) < 5000 && v1 === 'NOT_WHITELISTED',
    `RTC=${fromRtc[1]}, kaynak=${c1.source}, fark=${ms(c1.skewMs)}, listede olmayan kart=${v1}`);

  dev.setLink(true);
  const c2 = await networkClock(dev);
  check('R2: FW-1312 AC — ağ gelince saat ağca doğrulandı, sapma < 5 sn; sağlam RTC için kayma arızası yok',
    c2.skewMs !== null && Math.abs(c2.skewMs) < 5000 && !dev.logged('RTC KAYMASI'), `kaynak=${c2.source}, fark=${ms(c2.skewMs)}`);

  await dev.powerCut();
  dev = new Device('R3', FLASH, '', { kind: 'lost' });
  dev.setLink(false);
  const lost = await dev.waitFor(/RTC (.+?) — saat ağ gelene kadar güvenilmez/, 30000);
  await dev.waitFor(/yetki listesi: \d+ kart/, 15000);
  const c3 = await deviceClock(dev);
  const v3 = await offlineVerdict(dev);
  check('R3a: Pili bitmiş RTC (2000-01-01, OSF) ile sahte saat kurulmadı; çevrimdışı yetki saat yokken verilmez',
    !c3.trusted && c3.source === 'yok' && v3 === 'CLOCK_UNTRUSTED', `log="${lost[1]}", kaynak=${c3.source}, karar=${v3}`);
  dev.setLink(true);
  await dev.seen(/arıza sunucuya bildirildi: RTC_LOST_POWER/, 90000);
  const fixed = await dev.seen(/RTC ağ saatiyle ayarlandı: (\S+)/, 60000);
  const c3b = await networkClock(dev);
  const aLost = await alarm('LOST_POWER');
  check('R3b: FW-1312 AC — RTC arızası sunucuya bildirildi (WARNING DEVICE_CLOCK_FAULT); ağ gelince RTC onarıldı',
    aLost?.severity === 'WARNING' && c3b.skewMs !== null && Math.abs(c3b.skewMs) < 5000,
    `alarm=${JSON.stringify(aLost)}, RTC'ye yazılan=${fixed[1]}, fark=${ms(c3b.skewMs)}`);

  await dev.powerCut();
  dev = new Device('R4', FLASH, '', { kind: 'keep' });
  dev.setLink(false);
  const kept = await dev.waitFor(/saat RTC'den kuruldu: (\S+)/, 30000);
  const c4 = await deviceClock(dev);
  check('R4: Cihazın ağ saatiyle RTC\'ye yazdığı değer kalıcı: sonraki açılış ağ yokken doğru saatle',
    c4.source === 'RTC' && c4.skewMs !== null && Math.abs(c4.skewMs) < 5000, `RTC=${kept[1]}, fark=${ms(c4.skewMs)}`);

  await dev.powerCut();
  dev = new Device('R5', FLASH, '', { kind: 'keep', offsetMs: 60000 });
  const drift = await dev.waitFor(/RTC KAYMASI: ağ saatinden ([+-]\d+) ms/, 120000);
  await dev.seen(/arıza sunucuya bildirildi: RTC_DRIFT/, 60000);
  await dev.seen(/RTC ağ saatiyle ayarlandı: \S+ \(önceki fark [+-]\d+ ms\)/, 30000);
  const c5 = await networkClock(dev);
  const aDrift = await alarm('DRIFT');
  const ev = aDrift ? (await db.query('SELECT detail FROM alarm_events WHERE alarm_id = $1 ORDER BY occurred_at DESC LIMIT 1', [aDrift.id])).rows[0]?.detail : null;
  check('R5: 60 sn ileri kaymış RTC ağ gelince yakalandı: RTC_DRIFT sunucuda (kayma ms ile), saat ve RTC düzeltildi',
    Math.abs(Number(drift[1]) - 60000) < 3000 && Math.abs(Number(ev?.clockDriftMs) - 60000) < 3000 &&
      c5.skewMs !== null && Math.abs(c5.skewMs) < 5000,
    `cihaz=${drift[1]} ms, sunucu=${ev?.clockDriftMs} ms, sonra fark=${ms(c5.skewMs)}`);

  await dev.powerCut();
  dev = new Device('R6', FLASH, '', { kind: 'absent' });
  await dev.waitFor(/RTC yanıt vermiyor — saat ağ gelene kadar güvenilmez/, 30000);
  await dev.seen(/arıza sunucuya bildirildi: RTC_NOT_RESPONDING/, 90000);
  const c6 = await networkClock(dev);
  const aNone = await alarm('NOT_RESPONDING');
  check('R6: Yanıt vermeyen RTC sunucuya bildirildi; saat ağdan',
    aNone?.severity === 'WARNING' && c6.skewMs !== null && Math.abs(c6.skewMs) < 5000, `alarm=${JSON.stringify(aNone)}, fark=${ms(c6.skewMs)}`);

  await dev.powerCut();
  dev = new Device('R');
  await dev.waitFor(/ağ hazır, IP/, 30000);
  return dev;
}

/**
 * K) Anormal reset (FW-1313) — gerçek firmware gerçekten çöker / kilitlenir, QEMU yeniden başlatır:
 *   K1 ikmal sürerken yazılım çökmesi (abort → panik) → açılışta yarım oturum kurtarılır, röle kapalı başlar, kayıt
 *      operatör onayına düşer; reset PANIC olarak, oturumla birlikte sunucuya bildirilir (DEVICE_RESET:CRASH)
 *   K2 denetim döngüsü kilitlenir → görev watchdog'u 5 sn'de cihazı yeniden başlatır → TASK_WATCHDOG aynı alarma
 *   K3 olağan güç kesintisi (açılış = güç verme) alarm ÜRETMEZ
 */
async function resetScenarios(dev: Device, db: Client, check: Check, keys: string[]): Promise<Device> {
  const crashAlarm = async () => (await db.query(
    `SELECT id, severity, category, event_count FROM alarms WHERE tenant_id = 'comp-camsa' AND alarm_key = $1`,
    [`DEVICE_RESET:CRASH:${DEVICE_ID}`])).rows[0];
  const events = async (id: string) =>
    (await db.query('SELECT detail FROM alarm_events WHERE alarm_id = $1 ORDER BY occurred_at, id', [id])).rows.map((r) => r.detail);

  await dev.waitFor(/yeni karta hazır|ağ hazır, IP/, 20000).catch(() => undefined);
  dev.send(`kart ${CARD}`);
  const auth = await dev.waitFor(/yetki verildi: oturum (\S+),/, 30000);
  const session = auth[1];
  keys.push(`${DEVICE_ID}:${session}`);
  dev.send('akis 100 120');
  await new Promise((r) => setTimeout(r, 4000));
  dev.send('cokert');
  const why = await dev.skipTo(/ANORMAL RESET: (\w+)/, 60000);
  const rec = await dev.seen(/oturum (\S+) kurtarıldı/, 30000); // açılışta reset satırından önce de gelebilir
  dev.send('durum');
  const relay = await dev.waitFor(/durum: .*röle (\S+),/, 5000);
  const saved = await dev.seen(new RegExp(`ikmal kaydedildi: oturum ${session}, ([\\d.]+) L, (\\S+)`), 60000);
  await dev.seen(/arıza sunucuya bildirildi: UNEXPECTED_RESET/, 60000);
  const a1 = await crashAlarm();
  const ev1 = a1 ? await events(a1.id) : [];
  check('K1: FW-1313 — ikmal sırasında çökme: yeniden başladı, oturum kurtarıldı, röle kapalı, kayıt onaya düştü; sunucuda PANIC (oturumla)',
    why[1] === 'PANIC' && rec[1] === session && relay[1] === 'KAPALI' && saved[2] === 'DOĞRULAMA_BEKLIYOR' &&
      a1?.category === 'DEVICE_RESET' && a1.severity === 'WARNING' && ev1.length === 1 && ev1[0]?.resetReason === 'PANIC' &&
      ev1[0]?.sessionId === session,
    `sebep=${why[1]}, röle=${relay[1]}, kayıt=${saved[1]} L ${saved[2]}, olay=${JSON.stringify(ev1)}`);

  await dev.idle(60000);
  dev.send('kilitle');
  const wd = await dev.skipTo(/ANORMAL RESET: (\w+)/, 60000);
  await dev.waitFor(/ağ hazır, IP/, 30000);
  await dev.waitFor(/arıza sunucuya bildirildi: UNEXPECTED_RESET/, 60000); // K1'in satırı değil: yeni açılıştan sonraki
  const ev2deadline = Date.now() + 30000;
  let ev2: any[] = [];
  while (Date.now() < ev2deadline && ev2.length < 2) {
    ev2 = a1 ? await events(a1.id) : [];
    if (ev2.length < 2) await new Promise((r) => setTimeout(r, 1000));
  }
  const a2 = await crashAlarm();
  check('K2: FW-1313 — kilitlenen denetim döngüsünü görev watchdog\'u yeniden başlattı; TASK_WATCHDOG aynı çökme alarmında',
    wd[1] === 'TASK_WATCHDOG' && ev2.length === 2 && ev2[1]?.resetReason === 'TASK_WATCHDOG',
    `sebep=${wd[1]}, olaylar=${ev2.map((e) => e?.resetReason).join(', ')}`);

  await dev.powerCut();
  dev = new Device('K3');
  const boot = await dev.waitFor(/açılış sebebi: ESP-IDF (\d+)|ANORMAL RESET: (\w+)/, 30000);
  await dev.waitFor(/ağ hazır, IP/, 30000);
  await new Promise((r) => setTimeout(r, 8000)); // bekleyen bildirim olsaydı bu sürede giderdi
  const a3 = await crashAlarm();
  const others = await db.query(`SELECT count(*)::int AS n FROM alarms WHERE subject_id = $1 AND category = 'DEVICE_RESET'`, [DEVICE_ID]);
  check('K3: Olağan güç kesintisi (güç verme) alarm üretmez',
    !boot[2] && !dev.logged('arıza sunucuya bildirildi: UNEXPECTED_RESET') && a3?.event_count === a2?.event_count && others.rows[0].n === 1,
    `açılış=${boot[0]}, çökme alarmı olay sayısı=${a3?.event_count}, DEVICE_RESET alarmı=${others.rows[0].n}`);
  return dev;
}

async function api(method: string, path: string, body?: object, token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
}

async function ownerToken(): Promise<string> {
  const redis = new Redis({ host: process.env.REDIS_HOST || 'localhost', port: parseInt(process.env.REDIS_PORT || '6379', 10) });
  for (const k of await redis.keys('rl:auth-login:*')) await redis.del(k);
  redis.disconnect();
  const login = await api('POST', '/auth/login', { username: 'camsa', password: '123456' });
  return login.body.accessToken as string;
}

async function tlsScenarios(check: Check, replaced: (d: Device) => void): Promise<void> {
  const redis = new Redis({ host: process.env.REDIS_HOST || 'localhost', port: parseInt(process.env.REDIS_PORT || '6379', 10) });
  // Sahte broker: aynı adla (10.0.2.2) ama cihazın tanımadığı CA'yla imzalı sertifika. El sıkışma bitip bayt gelirse cihaz kandırılmıştır.
  const evilDir = path.join(process.env.FW_E2E_TLS_DIR as string, 'evil');
  let handshakes = 0;
  let bytes = 0;
  const evil = tls.createServer({ key: fs.readFileSync(path.join(evilDir, 'key.pem')), cert: fs.readFileSync(path.join(evilDir, 'cert.pem')) }, (s) => {
    handshakes++;
    s.on('data', (d) => { bytes += d.length; });
    s.on('error', () => undefined);
  });
  evil.on('tlsClientError', () => undefined);
  await new Promise<void>((r) => evil.listen(Number(process.env.FW_E2E_TLS_EVIL_PORT), '0.0.0.0', r));
  try {
    await redis.del(`device:${DEVICE_ID}:state`);
    let dev = new Device('I', TLS_FLASH);
    replaced(dev);
    await dev.waitFor(/TLS kökü: gömülü kurum CA'sı/, 30000);
    await dev.seen(/MQTT bağlandı/, 90000);
    let state: string | null = null;
    for (let i = 0; i < 40 && state !== 'ONLINE'; i++) {
      state = await redis.get(`device:${DEVICE_ID}:state`);
      if (state !== 'ONLINE') await new Promise((r) => setTimeout(r, 500));
    }
    check('I1: FW-1307 — cihaz broker\'a TLS ile (sertifika ve ad doğrulanarak) bağlandı, kendi kimliğiyle ONLINE', state === 'ONLINE', `durum=${state}`);

    await dev.powerCut();
    dev = new Device('I2', process.env.FW_E2E_TLS_EVIL_FLASH);
    replaced(dev);
    const refused = await dev.seen(/broker sertifikası DOĞRULANAMADI/, 60000).then(() => true, () => false);
    await new Promise((r) => setTimeout(r, 5000));
    const connected = dev.logged('MQTT bağlandı');
    check('I2: FW-1307 AC — sertifikası doğrulanmayan sahte broker\'a bağlanılmadı: tek MQTT baytı (kimlik dahil) gitmedi',
      refused && !connected && handshakes === 0 && bytes === 0, `ret=${refused}, bağlandı=${connected}, el sıkışma=${handshakes}, bayt=${bytes}`);
    await dev.powerCut();
  } finally {
    evil.close();
    redis.disconnect();
  }
}

async function setupScenarios(db: Client, check: Check, keys: string[], replaced: (d: Device) => void): Promise<void> {
  const WIFI_PASS = 'saha-parolasi-42';
  const portal = `http://127.0.0.1:${PORTAL_PORT}`;
  const token = await ownerToken();
  const deviceIds: string[] = [];
  const codes: string[] = [];
  const dev = new Device('H', BLANK, `,hostfwd=tcp:127.0.0.1:${PORTAL_PORT}-:80`);
  replaced(dev);

  const get = (path: string) => fetch(`${portal}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
  const state = async () => (await (await get('/api/state')).json()) as { phase: string; error: string; field: string; deviceId: string; claimed: boolean; tank: string; left: number };
  const post = async (form: Record<string, string>, header = true) => {
    const res = await fetch(`${portal}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(header ? { 'X-YT-Setup': '1' } : {}) },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(10000)
    });
    return { status: res.status, body: (await res.json().catch(() => ({}))) as { error?: string; field?: string } };
  };
  const settled = async () => {
    for (let i = 0; i < 60; i++) {
      const s = await state().catch(() => null);
      if (s && s.phase !== 'busy') return s;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('kurulum işi 30 sn içinde bitmedi');
  };
  const open = async () => {
    dev.send('kurulum');
    await dev.waitFor(/kurulum kipine geçiliyor/, 10000);
    await dev.waitFor(/KURULUM KİPİ: ağ "YAKIT-[0-9A-F]{6}"/, 30000);
    await dev.waitFor(/ağ hazır, IP/, 30000);
  };
  const newCode = async () => {
    const r = await api('POST', '/devices/claim-codes', { siteName: 'Gebze Ana Şantiye', deviceName: 'E2E Pompa', tankName: 'Gebze Ana Tank (T-1)' }, token);
    codes.push(r.body?.data?.code);
    return r.body?.data?.code as string;
  };
  const server = '10.0.2.2:5000';
  const base = { ssid: 'Saha Ağı', pass: WIFI_PASS, server: `http://${server}` };

  try {
    // H1 — kurulmamış cihaz ikmal yapmaz, ne yapılacağını söyler.
    await dev.waitFor(/Yapılandırma eksik/, 30000);
    const required = await dev.screen(/SETUP_REQUIRED: Kurulum gerekli \| Servis düğmesine \| 5 sn basın/);
    dev.send(`kart ${CARD}`);
    await dev.waitFor(/kart yok sayıldı: cihaz ikmale hazır değil/, 10000);
    check('H1: Kurulmamış cihaz kartı yok sayar, ekranda "Kurulum gerekli"', !!required, required?.replace(/^.*ekran: /, '') ?? 'YOK');

    // H2 — portal.
    await open();
    const html = await get('/');
    const text = await html.text();
    const captive = await get('/generate_204');
    const st = await state();
    const scan = (await (await get('/api/scan')).json()) as { ssid: string }[];
    const noHeader = await post({ ...base, claim: 'ABCDE23456' }, false);
    check('H2: FW-1317 AC — portal açıldı: gömülü sayfa, "oturum aç" yönlendirmesi, ağ listesi; başka sayfadan gönderim reddedilir',
      html.status === 200 && text.includes('Cihaz kurulumu') && !/https?:\/\/(?!www\.w3)/.test(text) && captive.status === 302 &&
        st.phase === 'open' && st.claimed === false && /^ESP32-[0-9A-F]{12}$/.test(st.deviceId) && scan[0]?.ssid === 'QEMU "ağ"' && noHeader.status === 403,
      `sayfa=${html.status} (${text.length} bayt), yönlendirme=${captive.status}, kimlik=${st.deviceId}, başlıksız=${noHeader.status}`);

    // H3 — hatalar: hiçbiri ayar yazmaz.
    const badPass = await post({ ...base, pass: 'kisa', claim: 'ABCDE23456' });
    const badUrl = await post({ ...base, server: 'ftp://x', claim: 'ABCDE23456' });
    const noCode = await post(base);
    await post({ ...base, pass: 'yanlis-parola', claim: 'ABCDE23456' });
    const wifi = await settled();
    await post({ ...base, claim: 'ABCDE23456' });
    const code = await settled();
    check('H3: Hatalı alan, WiFi parolası ve eşleştirme kodu ayrı ayrı açıklanır',
      badPass.status === 400 && badPass.body.field === 'pass' && badUrl.body.field === 'server' && noCode.body.field === 'claim' &&
        wifi.phase === 'failed' && wifi.field === 'pass' && code.phase === 'failed' && code.field === 'claim' && /geçersiz/.test(code.error) && !code.claimed,
      `${badPass.body.error} / ${wifi.error} / ${code.error}`);

    // H4 — süre dolunca kapanır, yarım ayar kalmaz.
    await dev.waitFor(/süre doldu — olağan kipe dönülüyor/, 60000);
    await dev.waitFor(/Yapılandırma eksik/, 30000);
    const closed = await get('/').then(() => 'açık', () => 'kapalı');
    check('H4: FW-1317 AC — portal süre dolunca kapandı; başarısız denemelerden ayar kalmadı', closed === 'kapalı', `portal ${closed}`);

    // H5 — kurulum.
    await open();
    const started = Date.now();
    const claimCode = await newCode();
    const accepted = await post({ ...base, claim: `${claimCode.slice(0, 5).toLowerCase()}-${claimCode.slice(5)}` });
    const doneState = await settled();
    const secs = (Date.now() - started) / 1000;
    const id = doneState.deviceId;
    deviceIds.push(id);
    await dev.waitFor(/kurulum bitti — olağan kipe dönülüyor/, 30000);
    const normal = await dev.waitFor(/Cihaz (\S+), tank "(.+?)", sunucu (\S+)/, 30000);
    const row = (await db.query('SELECT tenant_id, site_name, tank_name, mac_address, hardware_revision FROM hardware_devices WHERE device_id = $1', [id])).rows[0];
    check('H5: FW-1317 AC — kodla kurulum: cihaz kendi kimliğiyle kaydoldu, tank koddan geldi, olağan kipte açıldı',
      accepted.status === 202 && doneState.phase === 'done' && normal[1] === id && normal[2] === 'Gebze Ana Tank (T-1)' &&
        normal[3] === `http://${server}/api/v1` && row?.tenant_id === 'comp-camsa' && row.tank_name === 'Gebze Ana Tank (T-1)' &&
        /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(row.mac_address) && row.hardware_revision === 'rev-1',
      `${secs.toFixed(1)} sn, ${JSON.stringify(row)}`);

    // H6 — kurulan cihazla gerçek ikmal.
    await dev.waitFor(/ağ hazır, IP/, 30000);
    await dev.idle(60000);
    dev.send(`kart ${CARD}`);
    const auth = await dev.waitFor(/yetki verildi: oturum (\S+),/, 30000);
    keys.push(`${id}:${auth[1]}`);
    dev.send('akis 5 120');
    const saved = await dev.waitFor(/ikmal kaydedildi: oturum (\S+), ([\d.]+) L, (\S+)/, 60000);
    check('H6: Yeni kurulan cihaz ilk ikmali yaptı, sunucu kaydetti', saved[1] === auth[1] && Number(saved[2]) === 5 && saved[3] === 'DOĞRULANDI',
      `${saved[2]} L, ${saved[3]}`);
    await dev.idle(60000);

    // H7 — yalnızca ağ ayarı: kod istenmez, kimlik ve tank aynı kalır.
    await open();
    const before = await state();
    await post({ ssid: 'Yeni Modem', pass: 'baska-parola-9', server: `http://${server}` });
    const netOnly = await settled();
    await dev.waitFor(/kurulum bitti/, 30000);
    const same = await dev.waitFor(/Cihaz (\S+), tank "(.+?)",/, 30000);
    check('H7: Eşleştirilmiş cihazda yalnızca ağ ayarı değişti (kodsuz); kimlik ve tank aynı',
      before.claimed && netOnly.phase === 'done' && same[1] === id && same[2] === 'Gebze Ana Tank (T-1)', `${same[1]}, ${same[2]}`);

    // H8 — hiçbir gizli değer seri log'a yazılmadı.
    const leaks = [WIFI_PASS, 'yanlis-parola', 'baska-parola-9', claimCode].filter((v) => dev.logged(v));
    const longHex = dev.logged('"secret"');
    check('H8: FW-1317 — WiFi parolası, eşleştirme kodu ve secret hiçbir log satırında yok', leaks.length === 0 && !longHex, leaks.join(',') || 'yok');
  } finally {
    if (deviceIds.length) {
      await db.query('DELETE FROM hardware_devices WHERE device_id = ANY($1)', [deviceIds]).catch(() => undefined);
    }
    await db.query('DELETE FROM device_claim_codes WHERE code = ANY($1)', [codes]).catch(() => undefined);
  }
}

async function otaScenarios(dev: Device, db: Client, check: Check, keys: string[], replaced: (d: Device) => void): Promise<void> {
  const { signImage, signManifest } = (await import(path.resolve('../firmware/tools/ota-sign.mjs'))) as {
    signImage: (pem: string, image: Buffer, hw: string) => { version: string; sha256: string; signature: string };
    signManifest: (pem: string, m: { version: string; hardwareRevision: string; sha256: string }) => string;
  };
  const HW = 'rev-1';
  const pem = fs.readFileSync(path.join(OTA_DIR as string, 'ota-key.pem'), 'utf8');
  const attackerPem = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
  const image = (v: string) => fs.readFileSync(path.join(OTA_DIR as string, `ota-${v}.bin`));
  const token = await ownerToken();

  // İmaj sunucusu: cihaz 10.0.2.2 üzerinden indirir. kbps > 0 ise yavaşlatılır.
  let served: Buffer = Buffer.alloc(0);
  let kbps = 0;
  let hits = 0;
  const cdn = http.createServer((_req, res) => {
    hits++;
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': served.length });
    if (!kbps) return void res.end(served);
    const body = served;
    let off = 0;
    const timer = setInterval(() => {
      const n = Math.min(body.length - off, (kbps * 1024) / 10);
      res.write(body.subarray(off, off + n));
      off += n;
      if (off >= body.length) { clearInterval(timer); res.end(); }
    }, 100);
    res.on('close', () => clearInterval(timer));
  });
  await new Promise<void>((r) => cdn.listen(0, '0.0.0.0', r));
  const url = `http://10.0.2.2:${(cdn.address() as AddressInfo).port}/fw.bin`;

  const artifactId = `fwart-e2e-${crypto.randomBytes(4).toString('hex')}`;
  const before = (await db.query('SELECT hardware_revision, firmware_version, status FROM hardware_devices WHERE device_id = $1', [DEVICE_ID])).rows[0];
  await db.query(`UPDATE hardware_devices SET hardware_revision = $2, firmware_version = '1.0.0', status = 'AKTİF' WHERE device_id = $1`, [DEVICE_ID, HW]);
  await db.query(
    `INSERT INTO firmware_artifacts (id, version, hardware_revision, artifact_url, sha256, signature, created_by) VALUES ($1,'0.0.0',$2,$3,$4,'-','e2e')`,
    [artifactId, HW, url, '0'.repeat(64)]);
  const rollouts: string[] = [];
  /** Artefaktı yayınla ve gerçek dağıtımı başlat (komut MQTT ile gider; ACK/NACK beklenir). */
  const roll = async (m: { version: string; sha256: string; signature: string }) => {
    await db.query('UPDATE firmware_artifacts SET version = $2, sha256 = $3, signature = $4 WHERE id = $1', [artifactId, m.version, m.sha256, m.signature]);
    const res = await api('POST', '/firmware-rollouts', { firmwareArtifactId: artifactId }, token);
    const id = res.body?.data?.rollout?.id as string | undefined;
    if (id) rollouts.push(id);
    return { id, status: res.body?.data?.rollout?.status as string | undefined, raw: res };
  };
  const row = async (rolloutId?: string) =>
    (await db.query('SELECT status, failure_reason FROM firmware_rollout_devices WHERE rollout_id = $1', [rolloutId])).rows[0];
  const rolloutStatus = async (rolloutId?: string) =>
    (await db.query('SELECT status FROM firmware_rollouts WHERE id = $1', [rolloutId])).rows[0]?.status as string | undefined;
  const version = async () => (await db.query('SELECT firmware_version FROM hardware_devices WHERE device_id = $1', [DEVICE_ID])).rows[0].firmware_version;

  try {
    await dev.idle(60000);
    await dev.seen(/MQTT bağlandı/, 30000);
    await dev.seen(/yuva ota_0, sürüm 1\.0\.0, donanım rev-1, güncelleme açık/, 5000);

    // G1 — geçersiz imza (başka anahtarla imzalı).
    const good = image('1.1.0');
    served = good;
    const bad = await roll(signImage(attackerPem, good, HW));
    await dev.waitFor(/güncelleme REDDEDİLDİ \(BAD_SIGNATURE\)/, 20000);
    await dev.waitFor(/sonuç sunucuya bildirildi: FAILED/, 30000);
    const badRow = await row(bad.id);
    check('G1: FW-1311 AC — geçersiz imzalı güncelleme reddedildi: tek bayt indirilmedi, dağıtım durdu, sebep sunucuda',
      hits === 0 && bad.status === 'DURDURULDU' && badRow?.status === 'BAŞARISIZ' && badRow.failure_reason === 'BAD_SIGNATURE',
      `istek=${hits}, dağıtım=${bad.status}, satır=${JSON.stringify(badRow)}`);

    // G2 — imza geçerli, sunulan baytlar değiştirilmiş (CDN'e sızılmış).
    const tampered = Buffer.from(good);
    tampered[Math.floor(tampered.length / 2)] ^= 0x01;
    served = tampered;
    const tam = await roll(signImage(pem, good, HW));
    await dev.waitFor(/güncelleme kabul edildi: 1\.0\.0 → 1\.1\.0/, 20000);
    await dev.waitFor(/SHA-256 imzalı özetle tutmuyor/, 90000);
    await dev.waitFor(/sonuç sunucuya bildirildi: FAILED/, 30000);
    const tamRow = await row(tam.id);
    check('G2: Baytları değiştirilmiş imaj kurulmadı (ACK edilmiş olsa da satır BAŞARISIZ)',
      tamRow?.status === 'BAŞARISIZ' && tamRow.failure_reason === 'HASH_MISMATCH', JSON.stringify(tamRow));

    // G3 — indirme sürerken kart: ikmal öncelikli.
    served = good;
    kbps = 40; // ~20 sn
    const inst = await roll(signImage(pem, good, HW));
    await dev.waitFor(/indiriliyor: 1\.1\.0/, 60000);
    const midRow = await row(inst.id);
    const midStatus = await rolloutStatus(inst.id);
    await new Promise((r) => setTimeout(r, 3000));
    const cardAt = Date.now();
    dev.send(`kart ${CARD}`);
    await dev.waitFor(/indirme bırakılıyor: ikmal önceliği/, 5000);
    const auth = await dev.waitFor(/yetki verildi: oturum (\S+),/, 20000);
    const waited = Date.now() - cardAt;
    keys.push(`${DEVICE_ID}:${auth[1]}`);
    dev.send('akis 6 120');
    const saved = await dev.waitFor(/ikmal kaydedildi: oturum (\S+), ([\d.]+) L, (\S+)/, 60000);
    check('G3: FW-1311 AC/not — indirme sırasında kart okundu: indirme bırakıldı, ikmal yapıldı ve kaydedildi',
      saved[1] === auth[1] && Number(saved[2]) === 6 && waited < 10000, `yetki ${waited} ms'de, ${saved[2]} L, ${saved[3]}`);

    // G4 — ikmalden sonra kendiliğinden yeniden denenir, kurulur, denetimi geçer, kalıcı olur.
    kbps = 0;
    await dev.waitFor(/indiriliyor: 1\.1\.0/, 120000);
    await dev.waitFor(/indirme: doğrulandı/, 60000);
    await dev.waitFor(/yeni sürümle yeniden başlatılıyor: 1\.1\.0 \(ota_1\)/, 60000);
    const tot = await dev.waitFor(/K-faktörü [\d.]+ pals\/L, totalizatör ([\d.]+) L/, 30000);
    await dev.waitFor(/yuva ota_1, sürüm 1\.1\.0/, 10000);
    await dev.waitFor(/yeni imaj DENETİMDE/, 5000);
    await dev.waitFor(/yeni sürüm doğrulandı ve KALICI: 1\.1\.0/, 60000);
    await dev.waitFor(/sonuç sunucuya bildirildi: INSTALLED/, 30000);
    const instRow = await row(inst.id);
    check('G4b: IOT-306 — kabul edilen güncelleme KURULUYOR, dağıtım sürüyor; cihaz kurunca TAMAMLANDI',
      midRow?.status === 'KURULUYOR' && midStatus === 'DEVAM_EDIYOR' && (await rolloutStatus(inst.id)) === 'TAMAMLANDI',
      `${midRow?.status}/${midStatus} → ${await rolloutStatus(inst.id)}`);
    check('G4: İmzalı imaj kuruldu, sağlık denetimini geçti, kalıcı oldu; sayaç korundu; sunucuda BAŞARILI ve sürüm 1.1.0',
      instRow?.status === 'BAŞARILI' && (await version()) === '1.1.0' && Number(tot[1]) > 0, `${JSON.stringify(instRow)}, totalizatör=${tot[1]}`);

    await dev.powerCut();
    dev = new Device('G');
    replaced(dev);
    const persisted = await dev.waitFor(/yuva (\S+), sürüm (\S+), /, 30000);
    check('G5: Güç kesilip açılınca yeni sürümle devam (onaylanmış imaj geri alınmaz)', persisted[1] === 'ota_1' && persisted[2] === '1.1.0',
      `${persisted[1]} ${persisted[2]}`);
    await dev.seen(/MQTT bağlandı/, 60000);
    await dev.seen(/çevrimdışı listeler/, 60000); // ilk imzalı yanıt: saat eşit

    // G6 — eski (geçerli imzalı) sürüme döndürme girişimi.
    const sha = crypto.createHash('sha256').update(good).digest('hex');
    const down = await roll({ version: '1.0.5', sha256: sha, signature: signManifest(pem, { version: '1.0.5', hardwareRevision: HW, sha256: sha }) });
    await dev.waitFor(/güncelleme REDDEDİLDİ \(DOWNGRADE\)/, 20000);
    await dev.waitFor(/sonuç sunucuya bildirildi: FAILED/, 30000);
    check('G6: Eski sürüm geçerli imzayla bile kurulmaz', (await row(down.id))?.failure_reason === 'DOWNGRADE', JSON.stringify(await row(down.id)));

    // G7 — açılışta çöken imaj: bootloader eski yuvaya döner.
    served = image('1.2.0');
    const crash = await roll(signImage(pem, served, HW));
    await dev.waitFor(/yeni sürümle yeniden başlatılıyor: 1\.2\.0/, 120000);
    await dev.skipTo(/GERİ ALINDI: 1\.2\.0 çalışmadı \(BOOT_FAILED\)/, 60000);
    await dev.waitFor(/sonuç sunucuya bildirildi: ROLLED_BACK/, 60000);
    const crashRow = await row(crash.id);
    check('G7: FW-1311 AC — çöken imaj kendiliğinden geri alındı, eski sürüm çalışıyor, sunucuda GERİ_ALINDI',
      crashRow?.status === 'GERİ_ALINDI' && crashRow.failure_reason === 'BOOT_FAILED' && (await version()) === '1.1.0' &&
        (await rolloutStatus(crash.id)) === 'DURDURULDU', `${JSON.stringify(crashRow)}, dağıtım=${await rolloutStatus(crash.id)}`);

    // G8 — imaj çalışıyor ama sunucuya ulaşamıyor: süre dolunca geri alınır.
    await dev.seen(/çevrimdışı listeler/, 60000);
    served = image('1.3.0');
    const mute = await roll(signImage(pem, served, HW));
    await dev.waitFor(/yeni sürümle yeniden başlatılıyor: 1\.3\.0/, 120000);
    dev.setLink(false);
    await dev.waitFor(/sürüm 1\.3\.0/, 30000);
    await dev.waitFor(/sağlık denetimi geçilemedi \(SERVER_UNREACHABLE\) — GERİ ALINIYOR/, 90000);
    await dev.waitFor(/GERİ ALINDI: 1\.3\.0 çalışmadı \(SERVER_UNREACHABLE\)/, 30000);
    dev.setLink(true);
    await dev.waitFor(/sonuç sunucuya bildirildi: ROLLED_BACK/, 90000);
    const muteRow = await row(mute.id);
    check('G8: FW-1311 AC — sunucuya ulaşamayan imaj geri alındı; ağ gelince sonucu bildirildi',
      muteRow?.status === 'GERİ_ALINDI' && muteRow.failure_reason === 'SERVER_UNREACHABLE' && (await version()) === '1.1.0', JSON.stringify(muteRow));

    // G9 — geri dönen cihaz ikmale hazır.
    dev.send(`kart ${CARD}`);
    const again = await dev.waitFor(/yetki verildi: oturum (\S+),/, 60000);
    keys.push(`${DEVICE_ID}:${again[1]}`);
    dev.send('akis 4 120');
    const savedAgain = await dev.waitFor(/ikmal kaydedildi: oturum (\S+), ([\d.]+) L, (\S+)/, 60000);
    check('G9: Geri alma sonrası ikmal olağan sürüyor', Number(savedAgain[2]) === 4 && savedAgain[3] === 'DOĞRULANDI', `${savedAgain[2]} L, ${savedAgain[3]}`);
  } finally {
    cdn.closeAllConnections();
    cdn.close();
    await db.query('DELETE FROM alarm_events WHERE alarm_id IN (SELECT id FROM alarms WHERE subject_id = ANY($1))', [rollouts]);
    await db.query('DELETE FROM alarms WHERE subject_id = ANY($1)', [rollouts]);
    await db.query('DELETE FROM firmware_rollouts WHERE id = ANY($1)', [rollouts]);
    await db.query('DELETE FROM firmware_artifacts WHERE id = $1', [artifactId]);
    await db.query('UPDATE hardware_devices SET hardware_revision = $2, firmware_version = $3, status = $4 WHERE device_id = $1',
      [DEVICE_ID, before.hardware_revision, before.firmware_version, before.status]);
  }
}

async function mqttScenarios(dev: Device, db: Client, check: Check, keys: string[], calibrationIds: string[]): Promise<Device> {
  const redis = new Redis({ host: process.env.REDIS_HOST || 'localhost', port: parseInt(process.env.REDIS_PORT || '6379', 10) });
  const broker = await mqtt.connectAsync(MQTT_URL as string, {
    username: process.env.MQTT_USERNAME || undefined,
    password: process.env.MQTT_PASSWORD || undefined,
    clientId: `fw-e2e-${crypto.randomBytes(4).toString('hex')}`
  });
  const acks: Array<{ commandId?: string; status?: string }> = [];
  await broker.subscribeAsync(`command/v1/${DEVICE_ID}/ack`, { qos: 1 });
  broker.on('message', (_topic, payload) => {
    try { acks.push(JSON.parse(payload.toString())); } catch { /* yok say */ }
  });

  try {
    // D1 — presence: cihaz LWT'li bağlanır ve ONLINE yayınlar; sunucu Redis'e yazar.
    await dev.seen(/MQTT bağlandı/, 30000);
    let state: string | null = null;
    for (let i = 0; i < 30 && state !== 'ONLINE'; i++) {
      state = await redis.get(`device:${DEVICE_ID}:state`);
      if (state !== 'ONLINE') await new Promise((r) => setTimeout(r, 500));
    }
    check('D1: Cihaz MQTT\'ye bağlandı, sunucu presence\'ı ONLINE gördü', state === 'ONLINE', `device:${DEVICE_ID}:state=${state}`);

    // D2 — uzaktan kalibrasyon: portal → MQTT SET_K_FACTOR → cihaz uygular → HTTP ACK → ONAYLANDI.
    const token = await ownerToken();
    const cal = await api('POST', `/devices/${DEVICE_ID}/calibration`, { newKFactor: 459, reason: 'QEMU uçtan uca test' }, token);
    if (cal.body?.data?.id) calibrationIds.push(cal.body.data.id);
    await dev.waitFor(/kalibrasyon uygulandı: K=459\.0000/, 20000);
    await dev.waitFor(/kalibrasyon sunucuda onaylandı: K=459\.0000/, 20000);
    const calRow = await db.query(
      `SELECT cc.status, hd.k_factor FROM calibration_commands cc JOIN hardware_devices hd ON hd.device_id = cc.device_id WHERE cc.id = $1`,
      [cal.body?.data?.id]);
    check('D2: Portal kalibrasyonu cihaza ulaştı, uygulandı, sunucuda ONAYLANDI ve k_factor=459',
      calRow.rows[0]?.status === 'ONAYLANDI' && Number(calRow.rows[0]?.k_factor) === 459, JSON.stringify(calRow.rows[0]));

    // D3 — yeni K kalıcı: güç kesilip açılınca 459 ile başlar.
    await dev.powerCut();
    dev = new Device('D');
    const kLine = await dev.waitFor(/K-faktörü ([\d.]+) pals\/L/, 30000);
    check('D3: Kalibre edilen K-faktörü yeniden başlatmada korundu (NVS)', Number(kLine[1]) === 459, `K=${kLine[1]}`);
    await dev.waitFor(/ağ hazır, IP/, 30000);
    await dev.seen(/MQTT bağlandı/, 30000);

    // D4 — ikmal sürerken kalibrasyon REDDEDİLİR (o ikmalin litresi tutarsız olurdu).
    dev.send(`kart ${CARD}`);
    const auth = await dev.waitFor(/yetki verildi: oturum (\S+),/, 30000);
    keys.push(`${DEVICE_ID}:${auth[1]}`);
    dev.send('akis 100 120');
    await dev.waitFor(/akış: /, 5000);
    const busy = await api('POST', `/devices/${DEVICE_ID}/calibration`, { newKFactor: 455, reason: 'QEMU — ikmal sırasında' }, token);
    if (busy.body?.data?.id) calibrationIds.push(busy.body.data.id);
    await dev.waitFor(/kalibrasyon reddedildi \(DISPENSE_IN_PROGRESS\)/, 20000);
    await dev.waitFor(/kalibrasyon reddi sunucuya iletildi/, 20000);
    const busyRow = await db.query(
      `SELECT cc.status, hd.k_factor FROM calibration_commands cc JOIN hardware_devices hd ON hd.device_id = cc.device_id WHERE cc.id = $1`,
      [busy.body?.data?.id]);
    check('D4: İkmal sürerken gelen kalibrasyon NACK edildi (REDDEDILDI), k_factor 459 kaldı',
      busyRow.rows[0]?.status === 'REDDEDILDI' && Number(busyRow.rows[0]?.k_factor) === 459, JSON.stringify(busyRow.rows[0]));

    // D5a — kalıcı MQTT oturumunun kuyruğundan gelebilecek BAYAT, BAŞKA oturuma ait kesme emri
    // (saatler önce, eski bir oturum için) süren ikmali KESMEMELİ.
    await broker.publishAsync(`command/v1/${DEVICE_ID}`, JSON.stringify({
      command: 'FORCE_CUTOFF', reason: 'MAX_LITERS_EXCEEDED', sessionId: 'dsess-eski-oturum',
      issuedAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString()
    }), { qos: 1 });
    await dev.waitFor(/FORCE_CUTOFF komutu yok sayıldı \(BASKA_OTURUM/, 10000);
    dev.send('durum');
    const still = await dev.waitFor(/durum: (\w+),.*röle (\S+),/, 5000);
    check('D5a: Eski oturuma ait bayat FORCE_CUTOFF yok sayıldı, ikmal sürüyor',
      still[1] === 'PUMPING' && still[2] === 'AÇIK', `durum=${still[1]}, röle=${still[2]}`);

    // D5 — broker'dan FORCE_CUTOFF (IOT-305, commandId'li): röle kesilir, ack gelir, ikmal kaydedilir.
    const commandId = `e2e-${crypto.randomBytes(6).toString('hex')}`;
    await broker.publishAsync(`command/v1/${DEVICE_ID}`,
      JSON.stringify({ command: 'FORCE_CUTOFF', reason: 'E2E_TEST', commandId, issuedAt: new Date().toISOString() }), { qos: 1 });
    await dev.waitFor(/MQTT kesme emri: FORCE_CUTOFF \(E2E_TEST\)/, 10000);
    const end = await dev.waitFor(/ikmal bitti \((\w+)\), ([\d.]+) L/, 10000);
    let ack: { commandId?: string; status?: string } | undefined;
    for (let i = 0; i < 50 && !ack; i++) {
      ack = acks.find((a) => a.commandId === commandId);
      if (!ack) await new Promise((r) => setTimeout(r, 100));
    }
    check('D5: MQTT FORCE_CUTOFF röleyi kesti ve IOT-305 ack\'i yayınlandı',
      end[1] === 'FORCE_CUTOFF' && ack?.status === 'ACK', `sebep=${end[1]}, litre=${end[2]}, ack=${JSON.stringify(ack)}`);
    const cutShown = await dev.screen(/REMOTE_CUTOFF: Pompa uzaktan \| durduruldu/);
    check('D5b: FW-1316 — ekranda "Pompa uzaktan durduruldu"', !!cutShown, cutShown?.replace(/^.*ekran: /, '') ?? 'YOK');
    const saved = await dev.waitFor(/ikmal kaydedildi: oturum (\S+), ([\d.]+) L, (\S+)/, 30000);
    check('D6: Kesilen ikmal akan litreyle kaydedildi',
      Math.abs(Number(saved[2]) - Number(end[2])) < 0.01, `kesilen=${end[2]} L, kaydedilen=${saved[2]} L, ${saved[3]}`);
  } finally {
    await broker.endAsync().catch(() => undefined);
    redis.disconnect();
  }
  return dev;
}

run().catch((err) => {
  console.error('💥 Test çalıştırılamadı:', err);
  process.exit(1);
});
