import express from 'express';
import cors from 'cors';
import http from 'http';

import { config } from './config/env';
import { initSocketServer } from './socket/socketServer';
import { traceMiddleware, httpLoggerMiddleware } from './middleware/loggerMiddleware';
import { globalErrorHandler, notFoundHandler, registerProcessExceptionHandlers } from './middleware/errorHandler';
import { httpMetricsMiddleware, metricsHandler, startBusinessMetricsRefresher } from './observability/metrics';
import { setupGracefulShutdown, isServerShuttingDown } from './utils/shutdown';
import { logger } from './utils/logger';
import { pool } from './db/postgresPool';
import { redisPool } from './db/redisPool';
import { mqttService } from './iot/mqttClient';
import { startCommandQueueEngine } from './iot/commandQueueService';
import { startUnauthorizedFlowDetectionEngine } from './iot/unauthorizedFlowDetector';
import { startTheftDetectionEngine } from './services/theftDetectionService';
import routes from './routes/routes';
import { mountApiDocs } from './docs/openapi';
import { startBackgroundJobs } from './jobs';
import { seedLegacyHardwareDevicesIfMissing } from './db/adminDb';
import { initSentry, flushSentry } from './observability/sentry';
import { createSentryTunnelHandlers } from './observability/sentryTunnel';
import { sentryTunnelRateLimiter } from './middleware/rateLimitMiddleware';
import { drainSocketClients } from './socket/socketServer';

// NOTE: environment variables are loaded by ./bootstrap.ts (the real process
// entry point — see package.json `dev`/`build`), BEFORE this module or any of
// its imports evaluate. Do not call dotenv.config() here: by the time this
// file's own top-level code would run, everything it imports above (down to
// tokenService's module-scope JWT secret reads) has already been evaluated,
// so a dotenv.config() call at this point would always be too late.

// Register process-level uncaughtException and unhandledRejection handlers
registerProcessExceptionHandlers();
// RES-907: hata izleme (DSN yoksa no-op). Sürüm etiketi APP_VERSION (OPS-1110). Kişisel veri: observability/sentryScrub.ts.
initSentry();

const app = express();
const PORT = config.PORT;

// TEST_PLAN.md §5.1 (OWASP A05 — Security Misconfiguration): Express
// varsayılan olarak her yanıta `X-Powered-By: Express` ekler. Tek başına bir
// açık değil ama saldırgana bedava parmak izi verir (hangi yığın, dolayısıyla
// hangi CVE'leri denemeli). Kapatmanın hiçbir işlevsel maliyeti yok.
app.disable('x-powered-by');

// TEST_PLAN.md §5 (OWASP A04/A07) — Express önündeki TEK reverse proxy'ye güven.
//
// BULGU (canlı kanıtlandı): bu ayar yoktu. Tüm tarayıcı trafiği nginx
// üzerinden geldiği için Express her isteğin IP'sini NGINX KONTEYNERİNİN IP'si
// sanıyordu (`rl:auth-login:172.18.0.5`). Sonuç: IP bazlı rate limiter'lar
// kişi başına değil PLATFORM GENELİNDE tek bir kova gibi çalışıyordu.
// Ölçülen etki: 172.18.0.8'deki bir "saldırgan" kimlik bilgisi olmadan 10 istek
// attı; 172.18.0.7'deki meşru kullanıcı doğru şifreyle 429 aldı — yani 15
// dakikada 10 istekle HERKESİN girişi kilitlenebiliyordu. Aynı sebeple audit
// log / oturum kayıtlarındaki IP'ler de hep nginx'i gösteriyordu.
//
// Neden `1` (sayı) ve 'loopback, uniquelocal' gibi bir aralık DEĞİL: dağıtım
// topolojisi tam olarak tek atlama (istemci → nginx → backend). nginx
// `$proxy_add_x_forwarded_for` ile gerçek `$remote_addr`'i listenin SONUNA
// ekliyor; `trust proxy = 1` Express'in yalnızca bu son girdiyi almasını sağlar,
// istemcinin kendi gönderdiği sahte X-Forwarded-For girdileri (listenin
// solunda kalır) YOK SAYILIR. Aralık tabanlı güven ise özel ağdaki bir
// istemcinin sahte başlıkla limiti atlatmasına izin verirdi.
//
// ÖNKOŞUL: backend'in portu dışarıya YAYINLANMAMALI (OPS-1102 bunu zaten
// kaldırdı) — doğrudan erişilebilen bir backend'de istemci X-Forwarded-For'u
// kendisi yazıp her istekte "farklı IP" olarak görünebilir. Araya ikinci bir
// proxy (ör. bulut load balancer) eklenirse bu sayı 2 olmalıdır.
app.set('trust proxy', 1);

// TEST_PLAN.md §5.2 — CORS artık VARSAYILAN OLARAK KAPALI.
// Eskiden `app.use(cors())` çağrılıyordu; bu, her yanıta
// `Access-Control-Allow-Origin: *` ekleyip API'yi her origin'e açıyordu.
// Gerekli değildi: nginx SPA'yı ve /api'yi aynı origin'den sunuyor, frontend
// göreli yol (`/api/v1`) kullanıyor, saha cihazları ise tarayıcı olmadığı
// için CORS'a tabi değil. Artık yalnızca CORS_ALLOWED_ORIGINS ile AÇIKÇA
// izin verilen origin'ler geçer (bkz. config/env.ts).
const corsAllowedOrigins = (config.CORS_ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

if (corsAllowedOrigins.length > 0) {
  app.use(cors({ origin: corsAllowedOrigins, credentials: true }));
  logger.info({ corsAllowedOrigins }, '🌐 [CORS] Yalnızca tanımlı origin listesine izin veriliyor.');
} else {
  logger.info('🌐 [CORS] Kapalı (same-origin). Gerekirse CORS_ALLOWED_ORIGINS ile açın.');
}

// OPS-1107: HTTP süre/sayaç metrikleri EN ERKEN middleware — kapanma 503'leri ve tüm yollar ölçülür. /metrics API dışıdır (nginx proxy'lemez).
app.use(httpMetricsMiddleware);
app.get('/metrics', metricsHandler());

// Graceful Shutdown Check Middleware (returns 503 Service Unavailable if shutting down)
// RES-906 Kritik Not 3: liveness ve legacy /health bu 503'ten MUAF — süreç
// kapanırken de canlıdır; onları da 503'lersek orkestratör liveness probe'u
// başarısız sayıp konteyneri drenaj ortasında öldürür. /health/ready ise
// KASITLI olarak 503 döner (trafik çekilsin).
const LIVENESS_PATHS = new Set(['/api/v1/health', '/api/v1/health/live']);
app.use((req, res, next) => {
  if (isServerShuttingDown() && !LIVENESS_PATHS.has(req.path)) {
    res.setHeader('Connection', 'close');
    return res.status(503).json({
      success: false,
      error: 'SERVICE_UNAVAILABLE',
      message: 'Sunucu kapanma modunda, yeni istek kabul edilmiyor.',
    });
  }
  next();
});

// Trace ID & Structured Pino Request Logger
app.use(traceMiddleware);
app.use(httpLoggerMiddleware);

// Configure express.json to preserve rawBody Buffer for HMAC-SHA256 hardware signature verification.
// IOT-303.1: varsayılan Express limiti (100kb) 1000+ kayıtlık bir sync-batch
// isteğini (ör. 1000 kayıt ≈ 200KB) 413 ile reddediyordu — ticket'ın kendi
// senaryosu "3 günlük kesinti ≈ 1.500 kayıt"ı NORMAL kabul ediyor, kenar
// durum değil. FLEET-1409: 10MB'lık bir araç belgesi base64'e çevrilince
// ~%33 şişer (≈13.3MB) — JSON gövdesi (dosya + birkaç metadata alanı) bu
// yüzden 10mb sınırını AŞARDI, limit 15mb'a çekildi (13.3MB + pay).
app.use(express.json({
  limit: '15mb',
  verify: (req: any, _res, buf) => {
    req.rawBody = buf;
  }
}));

// Global middleware to parse JSON bodies
// Apply Tenant Context is now handled by authenticateJWT middleware per-route.

mountApiDocs(app);

// Mount Routes
// RES-907: tarayıcı hata olayları için same-origin Sentry tüneli (kimliksiz; IP limitli; yalnızca yapılandırılmış DSN'e iletir, PII sunucuda temizlenir).
app.post('/api/v1/monitoring/sentry-tunnel', sentryTunnelRateLimiter, ...createSentryTunnelHandlers());
app.use('/api/v1', routes);

// 404 Handler for Unmatched API Endpoints
app.use('/api/v1', notFoundHandler);

// Global Exception Filter & Error Handler (Must be attached last)
app.use(globalErrorHandler);

// FE-801: Socket.io, Express ile AYNI HTTP sunucusuna (tek port, tek TLS
// sertifikası) bağlanır — bu yüzden app.listen() yerine http.createServer(app)
// kullanılıp Socket.io ona attach edilir, sonra o sunucu dinlemeye başlar.
const httpServer = http.createServer(app);
initSocketServer(httpServer);

/**
 * AUTH-202.3: eski statik REGISTERED_HARDWARE_DEVICES'ın yerini alan 3 demo
 * cihazının hardware_devices tablosuna taşınması, sunucu dinlemeye
 * BAŞLAMADAN ÖNCE tamamlanmalı — aksi halde ilk gelen donanım istekleri
 * (örn. CI'daki testHardwareAuth.ts, /health yeşil olur olmaz başlar) cihazı
 * "kayıtlı değil" bulup 401 alabilir (bkz. adminDb.ts
 * seedLegacyHardwareDevicesIfMissing).
 */
async function startServer(): Promise<void> {
  // CI'daki OPS-1101 SIGTERM testi POSTGRES_HOST=__CI_SKIP__ ile (DB'siz)
  // çalışır — MQTT_URL'deki AYNI sözleşme. Bu kontrol olmadan seed, listen ve
  // setupGracefulShutdown'dan ÖNCE DB'ye bağlanmaya çalışıp takılıyor/çöküyor;
  // SIGTERM handler'sız bir sürece gelip testi (AUTH-202.3'ten beri) kırıyordu.
  if (config.POSTGRES_HOST !== '__CI_SKIP__') {
    await seedLegacyHardwareDevicesIfMissing({
      HW_SECRET_ESP32_PUMP_01: config.HW_SECRET_ESP32_PUMP_01,
      HW_SECRET_ESP32_TANK_01: config.HW_SECRET_ESP32_TANK_01,
      HW_SECRET_ESP32_FLOW_ISR: config.HW_SECRET_ESP32_FLOW_ISR
    });
  }

  const server = httpServer.listen(PORT, () => {
    logger.info({
      port: PORT,
      environment: config.NODE_ENV,
      features: ['AsyncLocalStorage RLS', 'HMAC Auth', 'Pino Logger', 'Global Exception Filter', 'Graceful Shutdown', 'MQTT & LWT', 'Socket.io'],
    }, `🚀 [OPS-1101] Yakıttakip Backend Sunucusu Başlatıldı!`);

    // Start MQTT Listener & event-driven IoT engines (idempotent)
    if (config.MQTT_URL !== '__CI_SKIP__') {
      startTheftDetectionEngine();
      startUnauthorizedFlowDetectionEngine();
      startCommandQueueEngine();
      mqttService.connect();
    }
  });

  // Arka plan işleri (zaman aşımı süpürücüleri, günlük turlar, kuyruklar): bkz. jobs/
  const stopBackgroundJobs = startBackgroundJobs();

  // OPS-1107: iş metrikleri (cihaz/alarm/ikmal/e-İrsaliye kuyruğu) arka planda 30 sn'de bir yenilenir.
  const stopBusinessMetricsRefresher = startBusinessMetricsRefresher();

  // Setup Graceful Shutdown listeners (SIGTERM, SIGINT)
  const SOCKET_DRAIN_WINDOW_MS = 8000;
  setupGracefulShutdown(server, {
    timeoutMs: 30000,
    // OPS-1110: WebSocket istemcilerini 8 sn'ye yayarak kopar (bkz. drainSocketClients);
    // aksi halde server.close() tamamlanmaz ve 30 sn zorla-çıkışa takılır.
    onShutdownStart: async () => { await drainSocketClients(SOCKET_DRAIN_WINDOW_MS); },
    onShutdown: async () => {
      logger.info(`🔌 [Shutdown] Eknak kaynak temizliği çalıştırılıyor...`);

      stopBackgroundJobs();
      stopBusinessMetricsRefresher();
      await flushSentry(2000); // RES-907: kapanırken bekleyen hata olaylarını gönder

      // RES-906 Kritik Not 2: ÖNCE MQTT abonelikleri kapanmalı (yeni telemetri
      // girişi dursun), SONRA tamponlar boşalıp kaynaklar kapatılmalı — ters
      // sıra veri kaybına yol açar.
      await mqttService.disconnect();

      // ioTEventBus senkron bir EventEmitter; ayrı bir async telemetri
      // tamponu/kuyruğu YOK. MQTT kapandıktan sonra yeni 'telemetryData'
      // üretilmez; devam eden senkron dinleyicilerin (socketServer,
      // theftDetectionService) oturması için kısa bir bekleme, ardından
      // birbirinden bağımsız olan Redis + Postgres birlikte kapatılır.
      await new Promise((resolve) => setTimeout(resolve, 250));
      await Promise.all([
        redisPool.close(),
        pool.end()
      ]);
    },
  });
}

startServer().catch((err) => {
  logger.fatal({ err }, '🔥 [Bootstrap] Sunucu başlatılamadı.');
  process.exit(1);
});

export default app;
