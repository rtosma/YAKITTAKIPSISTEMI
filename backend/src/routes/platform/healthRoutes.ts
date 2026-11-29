import { Router, Request, Response, NextFunction } from 'express';
import { getTenantStore } from '../../context/tenantContext';
import { checkReadiness } from '../../services/readinessService';
import { isServerShuttingDown } from '../../utils/shutdown';
import { config } from '../../config/env';
import { authenticateJWT } from '../../middleware/authMiddleware';

const router = Router();

/**
 * @swagger
 * /health:
 *   get:
 *     summary: API Sağlık Durumu Kontrolü
 *     description: Sistemin ayakta olup olmadığını kontrol eder.
 *     responses:
 *       200:
 *         description: Başarılı, sistem ayakta.
 */
router.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'UP',
    timestamp: new Date().toISOString(),
    // OPS-1110: dağıtım/rollback sonrası "hangi sürüm trafik alıyor?" sorusunun tek adımlı cevabı.
    version: config.APP_VERSION,
    service: 'Yakıttakip Backend API [ARCH-101 / RES-901 / AUTH-201 (PostgreSQL Connected)]'
  });
});

/**
 * @swagger
 * /health/live:
 *   get:
 *     summary: Liveness Probe (RES-906)
 *     description: >
 *       Süreç ayakta mı — bağımlılıklara (DB/Redis/MQTT) BAKMAZ (Kritik Not
 *       3: aksi halde Redis kesintisi sonsuz konteyner restart'ına yol açar).
 *       Kapanma sırasında bile 200 döner (süreç canlı, yalnızca readiness
 *       düşer). index.ts'teki shutdown-503 middleware'i bu yolu muaf tutar.
 *     responses:
 *       200:
 *         description: Süreç canlı.
 */
router.get('/health/live', (_req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  res.json({ status: 'UP', shuttingDown: isServerShuttingDown(), timestamp: new Date().toISOString() });
});

/**
 * @swagger
 * /health/ready:
 *   get:
 *     summary: Readiness Probe (RES-906)
 *     description: >
 *       DB + Redis + MQTT erişilebilir VE sunucu kapanma modunda değilse 200,
 *       aksi halde 503 (bağımlılık bazlı durum gövdededir). Sonuç 3 sn
 *       cache'lenir (Kritik Not 1). SIGTERM alındığında derhal 503 döner ki
 *       orkestratör trafiği bu pod'dan çeksin.
 *     responses:
 *       200:
 *         description: Hazır — trafik alabilir.
 *       503:
 *         description: Hazır değil (bağımlılık erişilemez ya da kapanıyor).
 */
router.get('/health/ready', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    res.set('Cache-Control', 'no-store');
    if (isServerShuttingDown()) {
      res.status(503).json({ ready: false, reason: 'SHUTTING_DOWN', checkedAt: new Date().toISOString() });
      return;
    }
    const result = await checkReadiness();
    res.status(result.ready ? 200 : 503).json(result);
  } catch (error: any) {
    next(error);
  }
});

/**
 * GET /api/v1/tenant-info
 * Returns AsyncLocalStorage context state for current request
 *
 * TEST_PLAN.md §0.1 (GAP-2): Bu uç KİMLİK DOĞRULAMASIZ açıktı. Sızdırdığı bir
 * veri yoktu (context yalnızca authenticateJWT içinde tenantStorage.run ile
 * kurulduğundan, kimlik doğrulamasız çağrıda `context` zaten undefined
 * dönüyordu) — ama bu, güvenliğin kodun BAŞKA bir yerindeki bir tesadüfe
 * bağlı olması demekti: tenant context'ini authenticateJWT'den ÖNCE dolduran
 * bir ara katman (ör. traceId/IP) eklendiği anda bu uç sessizce bir bilgi
 * ifşası hâline gelirdi. Tanılama amaçlı bir uç olduğu için kaldırılmadı,
 * kimlik doğrulaması arkasına alındı — böylece hem güvenli oldu hem de
 * GERÇEKTEN işe yarar hâle geldi (artık dolu bir context döndürüyor).
 */
router.get('/tenant-info', authenticateJWT, (_req: Request, res: Response) => {
  const store = getTenantStore();
  res.json({
    success: true,
    message: 'AsyncLocalStorage context başarıyla okundu.',
    context: store
  });
});

export default router;
