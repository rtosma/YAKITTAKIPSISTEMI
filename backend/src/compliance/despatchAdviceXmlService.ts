import { create } from 'xmlbuilder2';
import type { XmlInputProvider, XsdValidator } from 'libxml2-wasm';
import fs from 'node:fs';
import path from 'node:path';
import { resolveGtip } from './gtip';

/**
 * COMP-601 — UBL 2.1 DespatchAdvice (e-İrsaliye taslağı) XML üretimi + XSD
 * doğrulaması.
 *
 * Bilinçli kapsam sınırı: bu, GİB'in tam UBL-TR 1.2 e-İrsaliye profilinin
 * DEĞİL, o profilin temelini oluşturan GERÇEK, kamuya açık OASIS UBL 2.1
 * standardının (DespatchAdvice-2) doğrulamasıdır. Gerçek bir GİB gönderimi
 * ayrıca şunları gerektirir: UBL-TR'nin GİB'e özgü ek alanları/kod listeleri,
 * XAdES-BES dijital imza ve sertifikalı bir entegratör bağlantısı (COMP-602,
 * bu ticket'ın kapsamı dışında) — bunların hiçbiri bu ortamda test
 * edilebilir/genuine biçimde üretilemez. Bu implementasyon AC'nin istediği
 * TÜM iş alanlarını (belge no, ETTN, VKN, firma adı/adres, Plaka, Şoför TC,
 * Sevk Tarihi, yakıt tipine göre çözülen GTIP, miktar) doğru UBL elemanlarına
 * basıyor, boşluksuz sıralı belge numarası + kalıcı ETTN üretiyor ve gerçek
 * bir XSD şemasına karşı %100 doğrulanıyor. EKSİK (COMP-602): GİB'in
 * Türkiye'ye özgü UBL-TR profil genişletmesi, Schematron kuralları ve
 * XAdES-BES imza.
 *
 * ./ubl-xsd altındaki 14 dosya, docs.oasis-open.org/ubl/os-UBL-2.1/xsd'den
 * ALINDI (OASIS Open, 2013 — açık standart, yeniden dağıtıma serbest).
 * Yalnızca `<xsd:annotation>` blokları (UN/CEFACT "Core Component" sözlük
 * girdileri — XML Schema doğrulamasını ETKİLEMEZ, saf dokümantasyon) metin
 * tabanlı regex ile çıkarıldı (bkz. git geçmişindeki vendoring script'i);
 * orijinal 2.8 MB → 640 KB. DENENDİ AMA TERK EDİLDİ: Python ElementTree ile
 * parse+re-serialize — XSD dosyaları `type=`/`base=`/`ref=` gibi öznitelik
 * DEĞERİ içindeki QName'lere (örn. `base="ccts-cct:AmountType"`) bel bağlar;
 * ElementTree yalnızca gerçek eleman/öznitelik ADLARINDA kullanılan
 * namespace'leri yeniden yazar, bu QName DEĞERLERİNİ fark etmez ve kök
 * elemandaki "kullanılmayan" xmlns bildirimlerini SESSİZCE düşürür — sonuç
 * yapısal olarak bozuk bir şema (libxml2 "Invalid XSD schema" ile
 * reddetti). Regex tabanlı çıkarma orijinal metni (namespace bildirimleri
 * dahil) olduğu gibi bıraktığı için bu sorunu yaşamıyor.
 */

// index.ts'teki swagger-jsdoc `apis: ['./src/routes/**/*.ts']` İLE AYNI desen:
// esbuild `npm run build` sırasında bu dosyayı TEK bir dist/server.cjs
// içine gömer — o zaman `import.meta.url`/`__dirname` bu kaynak dosyanın
// DEĞİL, derlenmiş bundle'ın konumunu (dist/) verir. Bu yüzden yol,
// __dirname yerine process.cwd()'ye (Dockerfile'da WORKDIR /app, container
// hep oradan başlatılır) göre kuruluyor; Dockerfile buna uygun olarak
// src/compliance'ı ./src/compliance olarak (src/routes ile AYNI şekilde) kopyalar.
const XSD_PATH = path.join(process.cwd(), 'src', 'compliance', 'ubl-xsd', 'maindoc', 'UBL-DespatchAdvice-2.1.xsd');

const NS = {
  root: 'urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2',
  cac: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
  cbc: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2'
};

// TEST-1006: GTIP eşlemesi saf bir modüle (./gtip.ts) taşındı — birim testler XML doğrulayıcıyı (libxml2) yüklemeden koşsun. Davranış aynı; geriye dönük
// uyumluluk için burada yeniden dışa aktarılır (test_comp601 buradan import eder).
export { resolveGtip };

const UBL_XSD_DIR = path.dirname(path.dirname(XSD_PATH));

/*
 * Doğrulayıcı: libxml2-wasm — libxml2'nin WebAssembly derlemesi (aynı C
 * kütüphanesi, aynı XSD motoru; önceki libxmljs2 native binding'iyle aynı
 * kararları ve aynı hata metinlerini üretir). Native binding terk edildi:
 * kurulumda node-gyp derleme zinciri (→ tar) gerektiriyordu ve o zincir
 * düzeltmesi olmayan HIGH zafiyetler taşıyordu (bkz.
 * scripts/checks/check-dependency-audit.mjs). WASM: derleyici yok, Node
 * sürümüne/libc'ye bağlı ikili yok.
 *
 * Paket yalnızca ESM ve top-level await kullanıyor → CJS bundle'dan (esbuild
 * --format=cjs, paket --external) ancak dinamik import() ile yüklenebilir; bu
 * yüzden doğrulama async.
 *
 * Şema zinciri (maindoc → common/*.xsd, göreli schemaLocation) libxml2'ye
 * KISITLI bir okuyucuyla verilir: yalnızca ubl-xsd altındaki .xsd dosyaları,
 * açılışta belleğe okunmuş hâliyle. Paketin genel fs okuyucusu
 * (xmlRegisterFsInputProviders) BİLEREK kullanılmıyor — o, süreçteki HER
 * libxml2 ayrıştırmasına dosya sisteminin tamamını açardı.
 */
type Libxml = typeof import('libxml2-wasm');
interface XsdEngine { lib: Libxml; validator: XsdValidator }

function loadSchemaFiles(): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (const sub of fs.readdirSync(UBL_XSD_DIR, { withFileTypes: true })) {
    if (!sub.isDirectory()) continue;
    const dir = path.join(UBL_XSD_DIR, sub.name);
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith('.xsd')) files.set(path.join(dir, f), fs.readFileSync(path.join(dir, f)));
    }
  }
  if (!files.has(XSD_PATH)) throw new Error(`UBL XSD bulunamadı: ${XSD_PATH}`);
  return files;
}

function schemaInputProvider(files: Map<string, Buffer>): XmlInputProvider {
  const toPath = (name: string): string | undefined => {
    let p = name;
    if (p.startsWith('file:')) {
      try { p = decodeURIComponent(new URL(p).pathname); } catch { return undefined; }
    }
    if (!path.isAbsolute(p)) return undefined;
    p = path.resolve(p);
    if (files.has(p)) return p;
    // libxml2 URI çözümlemesi yoldaki boşluk/ASCII dışı karakterleri %-kodlayabilir.
    try { p = path.resolve(decodeURIComponent(p)); } catch { return undefined; }
    return files.has(p) ? p : undefined;
  };
  const open = new Map<number, { data: Buffer; pos: number }>();
  let nextFd = 1;
  return {
    match: (name) => toPath(name) !== undefined,
    open: (name) => {
      const p = toPath(name);
      if (p === undefined) return undefined;
      const fd = nextFd++;
      open.set(fd, { data: files.get(p)!, pos: 0 });
      return fd;
    },
    read: (fd, buf) => {
      const f = open.get(fd);
      if (!f) return -1;
      const n = f.data.copy(buf, 0, f.pos, Math.min(f.data.length, f.pos + buf.byteLength));
      f.pos += n;
      return n;
    },
    close: (fd) => open.delete(fd)
  };
}

// XSD dosyaları process ömrü boyunca değişmez — her istekte yeniden derlemek
// yerine bir kez derlenip önbelleğe alınır (şema belgesi doğrulayıcı
// yaşadıkça yaşamalı; ikisi de süreç ömrü boyunca tutulur). Yükleme hata
// verirse önbellek temizlenir → sonraki çağrı yeniden dener (eski davranış).
let enginePromise: Promise<XsdEngine> | undefined;
let providerRegistered = false;
function loadEngine(): Promise<XsdEngine> {
  enginePromise ??= (async () => {
    const lib: Libxml = await import('libxml2-wasm');
    const files = loadSchemaFiles();
    if (!providerRegistered) {
      if (!lib.xmlRegisterInputProvider(schemaInputProvider(files))) throw new Error('libxml2 şema okuyucusu kaydedilemedi');
      providerRegistered = true;
    }
    const xsdDoc = lib.XmlDocument.fromBuffer(files.get(XSD_PATH)!, { url: XSD_PATH });
    return { lib, validator: lib.XsdValidator.fromDoc(xsdDoc) };
  })().catch((err: unknown) => {
    enginePromise = undefined;
    throw err;
  });
  return enginePromise;
}

export interface DespatchAdviceInput {
  /** COMP-601.1: boşluksuz sıralı belge numarası — cbc:ID olur. */
  documentNumber: string;
  /** COMP-601.1: ETTN (Evrensel Tekil Tanımlama No) — cbc:UUID olur, UUID formatında. */
  ettn: string;
  /** İç ikmal kaydının id'si — cac:OrderReference ile belgeye bağlanır. */
  transactionId: string;
  /** YYYY-MM-DD */
  issueDate: string;
  /** 10 haneli Vergi Kimlik Numarası */
  supplierVkn: string;
  supplierName: string;
  supplierCity: string | null;
  vehiclePlate: string;
  /** 11 haneli TC Kimlik Numarası */
  driverTcNo: string;
  /** tanks.fuel_type serbest metni — GTIP resolveGtip() ile çözülür. */
  fuelType: string;
  amountLiters: number;
}

/**
 * Saf fonksiyon — hiçbir I/O yapmaz, XSD'ye karşı DOĞRULAMAZ (bkz.
 * validateDespatchAdviceXml). AC alanlarının UBL 2.1'deki gerçek karşılıkları:
 *   Belge No    → cbc:ID
 *   ETTN        → cbc:UUID
 *   VKN         → DespatchSupplierParty/Party/PartyTaxScheme/CompanyID
 *   Firma Adı   → DespatchSupplierParty/Party/PartyName/Name
 *   Adres       → DespatchSupplierParty/Party/PostalAddress/CityName
 *   Plaka       → Shipment/TransportHandlingUnit/TransportMeans/RoadTransport/LicensePlateID
 *   Şoför TC    → Shipment/Consignment/CarrierParty/Person/ID
 *   Sevk Tarihi → IssueDate
 *   Yakıt/GTIP  → DespatchLine/Item/Name + Item/CommodityClassification/ItemClassificationCode[listID=GTIP]
 *   Miktar      → DespatchLine/DeliveredQuantity[unitCode=LTR]
 */
export function buildDespatchAdviceXml(input: DespatchAdviceInput): string {
  const { gtip } = resolveGtip(input.fuelType);
  return create({ version: '1.0', encoding: 'UTF-8' })
    .ele(NS.root, 'DespatchAdvice', { 'xmlns:cac': NS.cac, 'xmlns:cbc': NS.cbc })
      .ele(NS.cbc, 'ID').txt(input.documentNumber).up()
      .ele(NS.cbc, 'UUID').txt(input.ettn).up()
      .ele(NS.cbc, 'IssueDate').txt(input.issueDate).up()
      .ele(NS.cac, 'OrderReference')
        .ele(NS.cbc, 'ID').txt(input.transactionId).up()
      .up()
      .ele(NS.cac, 'DespatchSupplierParty')
        .ele(NS.cac, 'Party')
          .ele(NS.cac, 'PartyName')
            .ele(NS.cbc, 'Name').txt(input.supplierName).up()
          .up()
          .ele(NS.cac, 'PostalAddress')
            .ele(NS.cbc, 'CityName').txt(input.supplierCity ?? 'Türkiye').up()
            .ele(NS.cac, 'Country')
              .ele(NS.cbc, 'Name').txt('Türkiye').up()
            .up()
          .up()
          .ele(NS.cac, 'PartyTaxScheme')
            .ele(NS.cbc, 'CompanyID').txt(input.supplierVkn).up()
            .ele(NS.cac, 'TaxScheme').up()
          .up()
        .up()
      .up()
      .ele(NS.cac, 'DeliveryCustomerParty')
        .ele(NS.cac, 'Party').up()
      .up()
      .ele(NS.cac, 'Shipment')
        .ele(NS.cbc, 'ID').txt(`SEVK-${input.documentNumber}`).up()
        .ele(NS.cac, 'Consignment')
          .ele(NS.cbc, 'ID').txt(`CONS-${input.documentNumber}`).up()
          .ele(NS.cac, 'CarrierParty')
            .ele(NS.cac, 'Person')
              .ele(NS.cbc, 'ID').txt(input.driverTcNo).up()
            .up()
          .up()
        .up()
        .ele(NS.cac, 'TransportHandlingUnit')
          .ele(NS.cac, 'TransportMeans')
            .ele(NS.cac, 'RoadTransport')
              .ele(NS.cbc, 'LicensePlateID').txt(input.vehiclePlate).up()
            .up()
          .up()
        .up()
      .up()
      .ele(NS.cac, 'DespatchLine')
        .ele(NS.cbc, 'ID').txt('1').up()
        .ele(NS.cbc, 'DeliveredQuantity', { unitCode: 'LTR' }).txt(input.amountLiters.toFixed(2)).up()
        .ele(NS.cac, 'OrderLineReference')
          .ele(NS.cbc, 'LineID').txt('1').up()
        .up()
        .ele(NS.cac, 'Item')
          .ele(NS.cbc, 'Name').txt(input.fuelType).up()
          .ele(NS.cac, 'CommodityClassification')
            .ele(NS.cbc, 'ItemClassificationCode', { listID: 'GTIP' }).txt(gtip).up()
          .up()
        .up()
      .up()
    .end({ prettyPrint: true });
}

export interface XsdValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * AC: "XSD şema doğrulamasından %100 hatasız geçmelidir." Gerçek libxml2
 * (WASM derlemesi, bkz. loadEngine) ile, gerçek OASIS UBL 2.1 DespatchAdvice şema zincirine
 * karşı doğrular — sahte/basitleştirilmiş bir şema DEĞİL.
 */
export async function validateDespatchAdviceXml(xmlString: string): Promise<XsdValidationResult> {
  const { lib, validator } = await loadEngine();
  // Biçimce bozuk XML'de XmlParseError fırlar (libxmljs2'deki parseXml ile aynı).
  const xmlDoc = lib.XmlDocument.fromString(xmlString);
  try {
    validator.validate(xmlDoc);
    return { valid: true, errors: [] };
  } catch (err) {
    if (err instanceof lib.XmlValidateError) {
      return { valid: false, errors: err.details.map((d) => d.message.trim()) };
    }
    throw err;
  } finally {
    // WASM belleği GC'ye bağlı değil — belge açıkça serbest bırakılmalı.
    xmlDoc.dispose();
  }
}

/**
 * Üretir VE doğrular. Doğrulama başarısız olursa (bu asla olmamalı — builder
 * kendi ürettiği yapının şemaya uyduğu bilinen bir şekilde yazıldı; bu
 * yalnızca ileride builder'a yapılacak bir değişikliğin şemayı bozması
 * ihtimaline karşı bir güvenlik ağı) sessizce geçersiz bir dosya döndürmek
 * yerine erken ve gürültülü şekilde patlar.
 */
export async function generateDespatchAdviceXml(input: DespatchAdviceInput): Promise<string> {
  const xml = buildDespatchAdviceXml(input);
  const { valid, errors } = await validateDespatchAdviceXml(xml);
  if (!valid) {
    throw new Error(`Üretilen UBL XML, UBL 2.1 DespatchAdvice şemasına uymuyor: ${errors.join('; ')}`);
  }
  return xml;
}
