import { Router, Response, NextFunction } from 'express';
import { getTenantCompanyProfile } from '../../db/tenantDb';
import {
  getAllCompanies,
  createCompanyWithOwner,
  updateCompanyAdmin,
  getModuleCatalog,
  getCompanyModuleAddons,
  addCompanyModuleAddon,
  removeCompanyModuleAddon,
  PACKAGE_TIERS,
  reapplyPackageDefaults
} from '../../db/adminDb';
import { runLicenseExpiryWarningSweep } from '../../services/licenseWarningService';
import { getUsageMeteringHistory, computeUsageMeteringForCurrentTenant } from '../../services/usageMeteringService';
import { validateRequest } from '../../middleware/validateMiddleware';
import { createCompanySchema, updateCompanySchema, moduleAddonSchema } from '../../schemas/companySchema';
import { NotFoundError, BadRequestError } from '../../utils/errors';
import { authenticateJWT, AuthenticatedRequest, authorizeRoles } from '../../middleware/authMiddleware';

const router = Router();

/**
 * @swagger
 * /companies/me:
 *   get:
 *     summary: Oturum Açan Firmanın Profili
 *     description: >
 *       JWT'deki tenant'a ait firma bilgisini döndürür (ad, kod, vergi no, şehir,
 *       lisans, modüller, şantiyeler). SITE_MANAGER rolünde yalnızca kullanıcının
 *       kendi şantiyesi listelenir; COMPANY_OWNER tüm şantiyeleri görür.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Firma profili başarıyla getirildi.
 *       404:
 *         description: Tenant'a karşılık gelen firma bulunamadı.
 */
router.get('/companies/me', authenticateJWT, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const profile = await getTenantCompanyProfile({
      role: req.user?.role,
      siteName: req.user?.siteName
    });
    res.json({ success: true, data: profile });
  } catch (error: any) {
    if (error.message === 'COMPANY_NOT_FOUND') {
      return next(new NotFoundError('Oturum açan kullanıcının firma kaydı bulunamadı.'));
    }
    next(error);
  }
});

/**
 * @swagger
 * /usage-metering:
 *   get:
 *     summary: Kullanım/Faturalama Geçmişi (BILL-1704)
 *     description: >
 *       Oturum açan firmanın dönemsel (aylık) kullanım ölçümü kayıtlarını
 *       (aktif cihaz sayısı, cihaz-gün, ikmal sayısı, telemetri paket
 *       sayısı, üretilen e-belge sayısı) en yeniden en eskiye listeler.
 *       Kayıtlar append-only'dir (bir dönem bir kez hesaplanır).
 *     security:
 *       - bearerAuth: []
 */
router.get('/usage-metering', authenticateJWT, authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 24;
    const history = await getUsageMeteringHistory(limit);
    res.json({ success: true, data: history });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /usage-metering/compute-now:
 *   post:
 *     summary: Bir Dönemin Kullanım Ölçümünü Hemen Hesapla (BILL-1704)
 *     description: >
 *       index.ts'teki günlük süpürücünün (bir önceki ay için) yaptığı işi bu
 *       tenant için MANUEL tetikler — ops/test için, ayın bitmesini beklemeden
 *       (`periodLabel` verilmezse bir önceki ay hesaplanır). Aynı dönem için
 *       tekrar çağrılması güvenlidir (append-only, ON CONFLICT DO NOTHING —
 *       zaten hesaplanmış bir dönem SESSİZCE atlanır, `data: null` döner).
 *     security:
 *       - bearerAuth: []
 */
router.post('/usage-metering/compute-now', authenticateJWT, authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const periodLabel = typeof req.body?.periodLabel === 'string'
      ? req.body.periodLabel
      : new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
    const record = await computeUsageMeteringForCurrentTenant(periodLabel);
    res.json({ success: true, data: record });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /companies:
 *   get:
 *     summary: Tüm Kiracı Firmalar (Süper Admin)
 *     description: >
 *       Platformdaki tüm firmaları (tenant'ları) tenant sınırı olmadan
 *       listeler. Yalnızca SUPER_ADMIN erişebilir — Geliştirici (Süper
 *       Admin) panelindeki "Tüm Firmalar" sayfası içindir.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Firma listesi başarıyla getirildi.
 */
router.get('/companies', authenticateJWT, authorizeRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const companies = await getAllCompanies();
    res.json({ success: true, totalCount: companies.length, data: companies });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /companies:
 *   post:
 *     summary: Yeni Kiracı Firma Oluştur (Süper Admin)
 *     description: Yeni bir firma + ilk şantiyesi + COMPANY_OWNER giriş hesabını oluşturur.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Firma oluşturuldu.
 */
router.post(
  '/companies',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN'),
  validateRequest({ body: createCompanySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const newCompany = await createCompanyWithOwner(req.body, req.user!.userId);
      res.json({ success: true, message: 'Firma başarıyla oluşturuldu.', data: newCompany });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /companies/{id}:
 *   patch:
 *     summary: Firma Lisans/Modül Güncelle (Süper Admin)
 *     description: Bir firmanın lisans durumunu ve/veya modül izinlerini günceller.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Firma güncellendi.
 */
router.patch(
  '/companies/:id',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN'),
  validateRequest({ body: updateCompanySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const updated = await updateCompanyAdmin(req.params.id, req.body, req.user!.userId);
      res.json({ success: true, message: 'Firma güncellendi.', data: updated });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /companies/{id}/module-addons:
 *   get:
 *     summary: Firmanın Ek Modül Satın Alımları (BILL-1703, Süper Admin)
 *     description: >
 *       Firmanın PAKETİNDEN bağımsız, tek tek açılmış (satın alınmış) ek
 *       modülleri listeler — paket değişse/yeniden uygulansa bile kaybolmaz.
 *     security:
 *       - bearerAuth: []
 */
/**
 * @swagger
 * /admin/module-catalog:
 *   get:
 *     summary: Modül Fiyat Kataloğu — Bilgi Amaçlı (BILL-1703, Süper Admin)
 *     description: >
 *       Her modülün aylık listelenen fiyatı (TL, KDV hariç) ve hangi
 *       paketlerde zaten dahil olduğu — satış/destek ekibinin bir firmaya ek
 *       modül satarken danışacağı TEK kaynak. Gerçek bir tahsilat/ödeme
 *       entegrasyonu DEĞİLDİR (ticket'ın kendi kapsam sınırı) — yalnızca
 *       bilgi amaçlıdır.
 *     security:
 *       - bearerAuth: []
 */
router.get('/admin/module-catalog', authenticateJWT, authorizeRoles('SUPER_ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, data: getModuleCatalog() });
});

router.get('/companies/:id/module-addons', authenticateJWT, authorizeRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const addons = await getCompanyModuleAddons(req.params.id);
    res.json({ success: true, data: addons });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /companies/{id}/module-addons:
 *   post:
 *     summary: Ek Modül Satın Alımı Ekle (BILL-1703, Süper Admin)
 *     description: >
 *       Bir modülü firmanın paketinden bağımsız olarak kalıcı şekilde açar
 *       (etkisi anında başlar) ve audit_logs'a MODULE_ADDON_GRANTED olarak yazar.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/companies/:id/module-addons',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN'),
  validateRequest({ body: moduleAddonSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      await addCompanyModuleAddon(req.params.id, req.body.moduleName, req.user!.userId);
      const addons = await getCompanyModuleAddons(req.params.id);
      res.json({ success: true, message: 'Ek modül eklendi.', data: addons });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /companies/{id}/module-addons/{moduleName}:
 *   delete:
 *     summary: Ek Modül Satın Alımını Kaldır (BILL-1703, Süper Admin)
 *     description: >
 *       Ek modülü kaldırır — firmanın paketi o modülü zaten içeriyorsa erişim
 *       KESİLMEZ, yalnızca paketin varsayılan değerine döner. audit_logs'a
 *       MODULE_ADDON_REVOKED olarak yazar.
 *     security:
 *       - bearerAuth: []
 */
router.delete('/companies/:id/module-addons/:moduleName', authenticateJWT, authorizeRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    await removeCompanyModuleAddon(req.params.id, req.params.moduleName, req.user!.userId);
    const addons = await getCompanyModuleAddons(req.params.id);
    res.json({ success: true, message: 'Ek modül kaldırıldı.', data: addons });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /admin/package-defaults/{package}/reapply:
 *   post:
 *     summary: Paket Varsayılanlarını Mevcut Firmalara Yeniden Uygula (BILL-1703, Süper Admin)
 *     description: >
 *       Bir paket tanımı (kodda) DEĞİŞTİĞİNDE o paketteki TÜM firmalara
 *       OTOMATİK yansımaz — bu uç, SUPER_ADMIN'in bilerek tetiklediği
 *       KONTROLLÜ bir yayılım. Her firma için modules = paket varsayılanı +
 *       ek modül satın alımları (addon'lar hep korunur) olarak yeniden
 *       kurulur; daha önceki ad-hoc (addon olmayan) manuel override'lar
 *       KASITLI olarak silinir. Her değişen firma için audit_logs'a
 *       PACKAGE_DEFAULTS_REAPPLIED yazılır.
 *     parameters:
 *       - in: path
 *         name: package
 *         required: true
 *         schema:
 *           type: string
 *           enum: [TEMEL, PROFESYONEL, KURUMSAL]
 *     security:
 *       - bearerAuth: []
 */
router.post('/admin/package-defaults/:package/reapply', authenticateJWT, authorizeRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const packageTier = req.params.package;
    if (!(PACKAGE_TIERS as string[]).includes(packageTier)) {
      throw new BadRequestError(`Geçersiz paket: ${packageTier}. Geçerli değerler: ${PACKAGE_TIERS.join(', ')}`);
    }
    const results = await reapplyPackageDefaults(packageTier as (typeof PACKAGE_TIERS)[number], req.user!.userId);
    res.json({
      success: true,
      data: { packageTier, companiesChecked: results.length, companiesChanged: results.filter((r) => r.changed).length, results }
    });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /admin/license-expiry-sweep:
 *   post:
 *     summary: Lisans Süresi Uyarı Turunu Şimdi Tetikle (BILL-1702)
 *     description: >
 *       index.ts'teki günlük otomatik süpürücünün yaptığı işi (lisansı
 *       30/15/7 gün içinde dolacak TÜM firmalar için alarm + Socket.io
 *       uyarısı) MANUEL tetikler — `resetDueQuotasForCurrentTenant`'ın
 *       aksine tek bir tenant'a değil TÜM platforma bakar (SUPER_ADMIN'e
 *       özel). Ops ekibi ve testler için — 24 saati beklemeden.
 *     security:
 *       - bearerAuth: []
 */
router.post('/admin/license-expiry-sweep', authenticateJWT, authorizeRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await runLicenseExpiryWarningSweep();
    res.json({ success: true, data: result });
  } catch (error: any) {
    next(error);
  }
});

export default router;
