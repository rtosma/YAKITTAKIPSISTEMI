import { Router, Response, NextFunction } from 'express';
import {
  createLabSample,
  getLabSamples,
  getLabSample,
  cancelLabSample,
  recordLabTestResult,
  getLabTestResults,
  getNonConformingLabResults
} from '../../db/tenantDb';
import { createLabSampleSchema, cancelLabSampleSchema, recordLabTestResultSchema } from '../../schemas/labSampleSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { siteScopeFor } from '../shared/accessRules';

const router = Router();

const LAB_MANAGER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;

/**
 * @swagger
 * /lab-samples:
 *   post:
 *     summary: Laboratuvar Numunesi Kaydet (INV-1507)
 *     description: '`{ sampleType, siteName, location?, referenceNo?, collectedAt, note? }`.'
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Numuneleri Listele (INV-1507)
 *     description: '`?status=&siteName=` filtreleri (SITE_MANAGER kendi şantiyesiyle kısıtlıdır).'
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/lab-samples',
  authenticateJWT,
  authorizeRoles(...LAB_MANAGER_ROLES),
  validateRequest({ body: createLabSampleSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const sample = await createLabSample(req.body, req.user!.userId);
      res.status(201).json({ success: true, data: sample });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/lab-samples',
  authenticateJWT,
  authorizeRoles(...LAB_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      res.json({ success: true, data: await getLabSamples({ siteRestriction: siteScopeFor(req.user!), status }) });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/lab-samples/:id',
  authenticateJWT,
  authorizeRoles(...LAB_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await getLabSample(req.params.id) });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /lab-samples/{id}/cancel:
 *   post:
 *     summary: Numuneyi İptal Et (INV-1507)
 *     description: '`{ reason }`.'
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/lab-samples/:id/cancel',
  authenticateJWT,
  authorizeRoles(...LAB_MANAGER_ROLES),
  validateRequest({ body: cancelLabSampleSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await cancelLabSample(req.params.id, req.body.reason, req.user!.userId) });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /lab-samples/{id}/results:
 *   post:
 *     summary: Test Sonucu Kaydet (INV-1507)
 *     description: >
 *       `{ testType, testedAt, resultValue?, unit?, specMin?, specMax?, conformity?, note? }`.
 *       Append-only. UYGUNSUZ sonuç AI-507'ye (LAB_NONCONFORMING_RESULT, CRITICAL) akar.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Numunenin Test Sonuçları (INV-1507)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/lab-samples/:id/results',
  authenticateJWT,
  authorizeRoles(...LAB_MANAGER_ROLES),
  validateRequest({ body: recordLabTestResultSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await recordLabTestResult(req.params.id, req.body, req.user!.userId);
      res.status(201).json({ success: true, data: result });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/lab-samples/:id/results',
  authenticateJWT,
  authorizeRoles(...LAB_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await getLabTestResults(req.params.id) });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /lab/nonconforming-results:
 *   get:
 *     summary: Şartname Dışı (UYGUNSUZ) Sonuçlar — Geçmiş Rapor (INV-1507)
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/lab/nonconforming-results',
  authenticateJWT,
  authorizeRoles(...LAB_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json({ success: true, data: await getNonConformingLabResults(siteScopeFor(req.user!)) });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
