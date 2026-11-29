import { Router, Response, NextFunction } from 'express';
import { getTenantSites, getTenantSiteDetails, createSiteWithManager, deleteTenantSite } from '../../db/tenantDb';
import { isPackageLimitReached } from '../../db/adminDb';
import { validateRequest } from '../../middleware/validateMiddleware';
import { createSiteSchema } from '../../schemas/siteSchema';
import { ConflictError } from '../../utils/errors';
import { authenticateJWT, AuthenticatedRequest, authorizeRoles } from '../../middleware/authMiddleware';

const router = Router();

/**
 * @swagger
 * /sites:
 *   get:
 *     summary: Şantiye Listesi
 *     description: Firmaya ait sistemde kayıtlı olan (kullanıcılar, tanklar, araçlar, şoförler üzerinden çıkarılan) tüm benzersiz şantiyeleri listeler.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Şantiye listesi başarıyla getirildi.
 */
router.get('/sites', authenticateJWT, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const sites = await getTenantSites();
    res.json({
      success: true,
      data: sites
    });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /sites/details:
 *   get:
 *     summary: Şantiye Kayıtları — id/ad/konum (FE-807)
 *     description: >
 *       GET /sites (yukarıda) BİLEREK yalnızca ad döner ve vehicles/tanks/
 *       drivers/users'ta REFERANS edilen ama `sites` tablosunda hiç kaydı
 *       olmayan adları da kapsar (uygulama genelindeki filtre/dropdown'lar
 *       bunu bekliyor). Bu uç AYRI, dar amaçlıdır — yalnızca GERÇEKTEN
 *       `sites` tablosunda kaydı olanların id/ad/konumunu döner.
 *     security:
 *       - bearerAuth: []
 */
router.get('/sites/details', authenticateJWT, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const sites = await getTenantSiteDetails();
    res.json({ success: true, data: sites });
  } catch (error: any) {
    next(error);
  }
});

/**
 * POST /api/v1/sites
 * AUTH-204: Yeni şantiyeyi ve o şantiyenin SITE_MANAGER kullanıcısını
 * (okunabilir kullanıcı adı + tek seferlik gösterilen geçici parola) TEK
 * işlemde oluşturur.
 */
router.post(
  '/sites',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER'),
  validateRequest({ body: createSiteSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      // BILL-1702 AC: "limit aşımında yeni kayıt engelleme" — bu uç hem yeni
      // bir ŞANTİYE hem yeni bir KULLANICI (SITE_MANAGER) oluşturduğu için
      // ikisi de kontrol edilir.
      const siteLimit = await isPackageLimitReached(req.user!.tenantId, 'sites');
      if (siteLimit.reached) {
        throw new ConflictError(
          `Paket limitine ulaşıldı: şantiye sayısı (${siteLimit.current}/${siteLimit.limit}). Devam etmek için paketinizi yükseltin.`
        );
      }
      const userLimit = await isPackageLimitReached(req.user!.tenantId, 'users');
      if (userLimit.reached) {
        throw new ConflictError(
          `Paket limitine ulaşıldı: kullanıcı sayısı (${userLimit.current}/${userLimit.limit}). Devam etmek için paketinizi yükseltin.`
        );
      }

      const { siteName, location } = req.body;
      const provisioned = await createSiteWithManager(siteName, location || 'Türkiye');

      res.json({
        success: true,
        message: `'${siteName}' şantiyesi ve şantiye yöneticisi hesabı başarıyla oluşturuldu. Geçici parola yalnızca bu yanıtta gösterilir — kaydedin.`,
        data: {
          site: provisioned.site,
          manager: {
            username: provisioned.username,
            temporaryPassword: provisioned.temporaryPassword,
            passwordExpiresAt: provisioned.passwordExpiresAt
          }
        }
      });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * DELETE /api/v1/sites/:siteName
 * Delete a site for the tenant in DB
 */
router.delete(
  '/sites/:siteName',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER'),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { siteName } = req.params;
      if (!siteName) {
        return res.status(400).json({
          success: false,
          error: 'VALIDATION_ERROR',
          message: 'Şantiye adı gereklidir.'
        });
      }

      const decodedSiteName = decodeURIComponent(siteName);
      await deleteTenantSite(decodedSiteName);

      res.json({
        success: true,
        message: `'${decodedSiteName}' şantiyesi veritabanından başarıyla silindi.`
      });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
