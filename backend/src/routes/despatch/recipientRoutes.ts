import { Router, Response } from 'express';
import {
  upsertRecipientTaxpayer,
  getRecipientTaxpayers,
  getRecipientTaxpayer,
  refreshRecipientObligation
} from '../../db/tenantDb';
import { validateTaxIdSchema, createRecipientSchema } from '../../schemas/recipientSchema';
import { validateTaxId } from '../../compliance/taxIdValidation';
import { getEInvoiceObligation } from '../../services/taxpayerRegistryService';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, AuthenticatedRequest, authorizeRoles } from '../../middleware/authMiddleware';

const router = Router();

// ── COMP-605: mükellef (VKN/TCKN) doğrulama + alıcı bilgisi ─────────────
const RECIPIENT_MANAGER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;

/**
 * @swagger
 * /taxpayers/validate:
 *   post:
 *     summary: VKN/TCKN Algoritmik Doğrulama + Mükellefiyet Sorgusu (COMP-605)
 *     description: '`{ taxId }` → { valid, kind (VKN|TCKN), obligation }. Mükellefiyet 24 sa önbelleklidir.'
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/taxpayers/validate',
  authenticateJWT,
  validateRequest({ body: validateTaxIdSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const v = validateTaxId(req.body.taxId);
    let obligation = null;
    if (v.ok) {
      const o = await getEInvoiceObligation(v.normalized);
      obligation = { obligated: o.obligated, source: o.source, checkedAt: o.checkedAt };
    }
    res.json({ success: true, data: { valid: v.ok, kind: v.kind, normalized: v.normalized, reason: v.reason, obligation } });
  })
);

/**
 * @swagger
 * /recipients:
 *   post:
 *     summary: Alıcı Mükellef Kaydı (COMP-605)
 *     description: >
 *       `{ taxId, title?, address?, taxOffice?, status? }`. VKN/TCKN geçersizse
 *       400. Kayıt oluşur ama zorunlu alan(lar) eksikse `warnings` ile döner.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Alıcı Mükellef Listesi (COMP-605)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/recipients',
  authenticateJWT,
  authorizeRoles(...RECIPIENT_MANAGER_ROLES),
  validateRequest({ body: createRecipientSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await upsertRecipientTaxpayer(req.body, req.user!.userId);
    res.status(201).json({ success: true, data: result });
  })
);

router.get(
  '/recipients',
  authenticateJWT,
  authorizeRoles(...RECIPIENT_MANAGER_ROLES),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const recs = await getRecipientTaxpayers();
    res.json({ success: true, totalCount: recs.length, data: recs });
  })
);

router.get(
  '/recipients/:id',
  authenticateJWT,
  authorizeRoles(...RECIPIENT_MANAGER_ROLES),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await getRecipientTaxpayer(req.params.id) });
  })
);

router.post(
  '/recipients/:id/refresh-obligation',
  authenticateJWT,
  authorizeRoles(...RECIPIENT_MANAGER_ROLES),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await refreshRecipientObligation(req.params.id) });
  })
);

export default router;
