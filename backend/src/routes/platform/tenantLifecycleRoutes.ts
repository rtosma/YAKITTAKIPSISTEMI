import { Router, Response, NextFunction } from 'express';
import { tenantLifecycleReasonSchema } from '../../schemas/tenantLifecycleSchema';
import {
  getTenantLifecycleStatus,
  freezeCompany,
  unfreezeCompany,
  scheduleTenantDeletion,
  cancelTenantDeletion,
  approveTenantDeletion,
  exportTenantDataEncrypted
} from '../../db/adminDb';
import { validateRequest } from '../../middleware/validateMiddleware';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';

const router = Router();

/**
 * @swagger
 * /admin/companies/{id}/lifecycle:
 *   get:
 *     summary: Tenant Yaşam Döngüsü Durumu (ARCH-108, Süper Admin)
 *     description: 'account_status (AKTİF/DONDURULDU/SILME_BEKLIYOR) + silme onay sayacı.'
 *     security:
 *       - bearerAuth: []
 */
router.get('/admin/companies/:id/lifecycle', authenticateJWT, authorizeRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await getTenantLifecycleStatus(req.params.id) });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /admin/companies/{id}/freeze:
 *   post:
 *     summary: Tenant'ı Dondur (ARCH-108, Süper Admin)
 *     description: '`{ reason }`. Girişi engeller, veriyi KORUR (hiçbir satır silinmez/değiştirilmez).'
 *     security:
 *       - bearerAuth: []
 * /admin/companies/{id}/unfreeze:
 *   post:
 *     summary: Dondurmayı Kaldır (ARCH-108, Süper Admin)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/admin/companies/:id/freeze',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN'),
  validateRequest({ body: tenantLifecycleReasonSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      await freezeCompany(req.params.id, req.body.reason, req.user!.userId);
      res.json({ success: true, data: await getTenantLifecycleStatus(req.params.id) });
    } catch (error: any) {
      next(error);
    }
  }
);

router.post('/admin/companies/:id/unfreeze', authenticateJWT, authorizeRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    await unfreezeCompany(req.params.id, req.user!.userId);
    res.json({ success: true, data: await getTenantLifecycleStatus(req.params.id) });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /admin/companies/{id}/schedule-deletion:
 *   post:
 *     summary: Kalıcı Silmeyi Planla (ARCH-108, Süper Admin)
 *     description: >
 *       `{ reason }`. Firmayı DONDURUR + 30 günlük bekleme süresini başlatır.
 *       Süre dolmadan `approve-deletion` çağrıları reddedilir.
 *     security:
 *       - bearerAuth: []
 * /admin/companies/{id}/cancel-deletion:
 *   post:
 *     summary: Planlanmış Silmeyi İptal Et (ARCH-108, Süper Admin)
 *     description: 'Firma AKTİF''e döner, toplanan onaylar silinir.'
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/admin/companies/:id/schedule-deletion',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN'),
  validateRequest({ body: tenantLifecycleReasonSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      await scheduleTenantDeletion(req.params.id, req.body.reason, req.user!.userId);
      res.json({ success: true, data: await getTenantLifecycleStatus(req.params.id) });
    } catch (error: any) {
      next(error);
    }
  }
);

router.post('/admin/companies/:id/cancel-deletion', authenticateJWT, authorizeRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    await cancelTenantDeletion(req.params.id, req.user!.userId);
    res.json({ success: true, data: await getTenantLifecycleStatus(req.params.id) });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /admin/companies/{id}/approve-deletion:
 *   post:
 *     summary: Kalıcı Silmeyi Onayla — İki Farklı Süper Admin Gerekir (ARCH-108)
 *     description: >
 *       30 günlük bekleme süresi dolmadan reddedilir. Aynı SUPER_ADMIN'in
 *       ikinci çağrısı sayacı artırmaz (idempotent) — GERÇEKTEN farklı bir
 *       SUPER_ADMIN onaylayınca (`approvalsCount>=2`) firma VE tüm verisi
 *       AYNI çağrıda kalıcı olarak silinir (`executed:true`).
 *     security:
 *       - bearerAuth: []
 */
router.post('/admin/companies/:id/approve-deletion', authenticateJWT, authorizeRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    res.json({ success: true, data: await approveTenantDeletion(req.params.id, req.user!.userId) });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /admin/companies/{id}/export:
 *   get:
 *     summary: Şifreli Tenant Veri Dışa Aktarımı (ARCH-108, Süper Admin)
 *     description: >
 *       Tenant'a ait TÜM tablolardaki (information_schema'dan tenant_id
 *       kolonuna göre ÇALIŞMA ZAMANINDA keşfedilir — sabit liste yok) satırları
 *       tek bir JSON belgesinde toplayıp AES-256-GCM ile şifreler, ikili
 *       (application/octet-stream) olarak indirir.
 *     security:
 *       - bearerAuth: []
 */
router.get('/admin/companies/:id/export', authenticateJWT, authorizeRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const encrypted = await exportTenantDataEncrypted(req.params.id);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="tenant-export-${req.params.id}-${new Date().toISOString().slice(0, 10)}.bin"`);
    res.send(encrypted);
  } catch (error: any) {
    next(error);
  }
});

export default router;
