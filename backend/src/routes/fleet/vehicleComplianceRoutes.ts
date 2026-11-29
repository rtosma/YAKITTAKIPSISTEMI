import { Router, Response } from 'express';
import {
  addVehicleComplianceDeadline,
  getVehicleComplianceDeadlines,
  getCurrentVehicleComplianceDeadlines,
  registerVehicleTire,
  getVehicleTires,
  recordTireTreadDepth,
  getVehicleTireStatus,
  getFleetComplianceDashboard,
  runFleetComplianceSweepForCurrentTenant
} from '../../db/tenantDb';
import {
  addVehicleComplianceDeadlineSchema,
  registerVehicleTireSchema,
  recordTireTreadDepthSchema
} from '../../schemas/vehicleComplianceSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';

const router = Router();

const COMPLIANCE_MANAGER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;
const COMPLIANCE_SCAN_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER'] as const;

/**
 * @swagger
 * /vehicles/{id}/compliance-deadlines:
 *   post:
 *     summary: Muayene/Egzoz/Sigorta Son Tarihi Ekle (FLEET-1408)
 *     description: '`{ deadlineType, issuedAt, dueDate, referenceNo?, note? }`. Append-only — yenileme yeni kayıtla yapılır.'
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Aracın Yasal Teslim Tarihi Geçmişi (FLEET-1408)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/vehicles/:id/compliance-deadlines',
  authenticateJWT,
  authorizeRoles(...COMPLIANCE_MANAGER_ROLES),
  validateRequest({ body: addVehicleComplianceDeadlineSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const record = await addVehicleComplianceDeadline(req.params.id, req.body, req.user!.userId);
    res.status(201).json({ success: true, data: record });
  })
);

router.get(
  '/vehicles/:id/compliance-deadlines',
  authenticateJWT,
  authorizeRoles(...COMPLIANCE_MANAGER_ROLES),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await getVehicleComplianceDeadlines(req.params.id) });
  })
);

router.get(
  '/vehicles/:id/compliance-deadlines/current',
  authenticateJWT,
  authorizeRoles(...COMPLIANCE_MANAGER_ROLES),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await getCurrentVehicleComplianceDeadlines(req.params.id) });
  })
);

/**
 * @swagger
 * /vehicles/{id}/tires:
 *   post:
 *     summary: Lastik Kaydı/Değişimi (FLEET-1408)
 *     description: >
 *       `{ position, brandModel?, installedAt, installedMeterValue, expectedLifespanKm, treadDepthMm }`.
 *       Aynı konumda aktif bir lastik varsa otomatik "DEĞİŞTİRİLDİ" işaretlenir.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Aracın Lastikleri (FLEET-1408)
 *     description: '`?includeReplaced=true` ile değiştirilmiş lastikler de listelenir.'
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/vehicles/:id/tires',
  authenticateJWT,
  authorizeRoles(...COMPLIANCE_MANAGER_ROLES),
  validateRequest({ body: registerVehicleTireSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const tire = await registerVehicleTire(req.params.id, req.body, req.user!.userId);
    res.status(201).json({ success: true, data: tire });
  })
);

router.get(
  '/vehicles/:id/tires',
  authenticateJWT,
  authorizeRoles(...COMPLIANCE_MANAGER_ROLES),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await getVehicleTires(req.params.id, req.query.includeReplaced === 'true') });
  })
);

/**
 * @swagger
 * /tires/{id}/tread-depth:
 *   patch:
 *     summary: Diş Derinliği Ölçümü Kaydet (FLEET-1408)
 *     description: '`{ treadDepthMm, measuredAt }`. Sadece AKTİF lastikler için.'
 *     security:
 *       - bearerAuth: []
 */
router.patch(
  '/tires/:id/tread-depth',
  authenticateJWT,
  authorizeRoles(...COMPLIANCE_MANAGER_ROLES),
  validateRequest({ body: recordTireTreadDepthSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const tire = await recordTireTreadDepth(req.params.id, req.body.treadDepthMm, req.body.measuredAt);
    res.json({ success: true, data: tire });
  })
);

router.get(
  '/tires/:id/status',
  authenticateJWT,
  authorizeRoles(...COMPLIANCE_MANAGER_ROLES),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await getVehicleTireStatus(req.params.id) });
  })
);

/**
 * @swagger
 * /fleet/compliance/dashboard:
 *   get:
 *     summary: Filo Uygunluk Panosu (FLEET-1408)
 *     description: 'Yaklaşan/geciken muayene-egzoz-sigorta + lastik değişimi ihtiyacı. Geciken kalemler critical:true.'
 *     security:
 *       - bearerAuth: []
 * /fleet/compliance/scan:
 *   post:
 *     summary: Uygunluk Taramasını Şimdi Çalıştır (FLEET-1408)
 *     description: 'Otomatik günlük süpürücü zaten çalışır; bu AI-507 alarmını hemen tetikler. Yalnızca SUPER_ADMIN/COMPANY_OWNER.'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/fleet/compliance/dashboard',
  authenticateJWT,
  authorizeRoles(...COMPLIANCE_MANAGER_ROLES),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await getFleetComplianceDashboard() });
  })
);

router.post(
  '/fleet/compliance/scan',
  authenticateJWT,
  authorizeRoles(...COMPLIANCE_SCAN_ROLES),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await runFleetComplianceSweepForCurrentTenant() });
  })
);

export default router;
