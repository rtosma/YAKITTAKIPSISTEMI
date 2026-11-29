import { Router, Response, NextFunction } from 'express';
import { auditSessionRevocation } from '../../db/tenantDb';
import { ForbiddenError, NotFoundError, BadRequestError } from '../../utils/errors';
import { pool } from '../../db/postgresPool';
import { listUserSessions, revokeOtherSessions, revokeSession } from '../../services/tokenService';
import { AuthenticatedRequest, authenticateJWT } from '../../middleware/authMiddleware';

const router = Router();

// ── AUTH-208: aktif oturum/cihaz listesi + uzaktan oturum kapatma ───────
const SESSION_ADMIN_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER'];

/**
 * Hedef kullanıcının çağıranın kendi kullanıcısı mı, yoksa (yetkiliyse) aynı
 * tenant'taki bir kullanıcı mı olduğunu çözer. Yetki yoksa/başka tenant ise
 * hata fırlatır.
 */
async function resolveSessionTargetUserId(req: AuthenticatedRequest): Promise<string> {
  const requested = (req.query.userId as string | undefined) || (req.body?.userId as string | undefined);
  if (!requested || requested === req.user!.userId) return req.user!.userId;
  if (!SESSION_ADMIN_ROLES.includes(req.user!.role)) {
    throw new ForbiddenError('Başka bir kullanıcının oturumlarını görüntüleme/kapatma yetkiniz yok.', { error: 'FORBIDDEN' });
  }
  const r = await pool.query('SELECT 1 FROM users WHERE id = $1 AND tenant_id = $2', [requested, req.user!.tenantId]);
  if (r.rows.length === 0) {
    throw new NotFoundError('Kullanıcı bu firmada bulunamadı.', { error: 'USER_NOT_FOUND' });
  }
  return requested;
}

/**
 * @swagger
 * /auth/sessions:
 *   get:
 *     summary: Aktif Oturum/Cihaz Listesi (AUTH-208)
 *     description: >
 *       Kullanıcının aktif oturumları (refresh token ailesi başına bir satır)
 *       — cihaz etiketi, IP, oluşturulma ve son kullanım zamanı, `current`
 *       bayrağı. `?userId=` ile COMPANY_OWNER/SUPER_ADMIN aynı firmadaki başka
 *       bir kullanıcının oturumlarını görebilir.
 *     security:
 *       - bearerAuth: []
 */
router.get('/auth/sessions', authenticateJWT, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const targetUserId = await resolveSessionTargetUserId(req);
    const isSelf = targetUserId === req.user!.userId;
    const sessions = await listUserSessions(targetUserId, isSelf ? req.user!.sid : undefined);
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, totalCount: sessions.length, data: sessions });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /auth/sessions/logout-others:
 *   post:
 *     summary: Diğer Tüm Oturumları Kapat (AUTH-208)
 *     description: Çağıranın MEVCUT oturumu dışındaki tüm oturumlarını iptal eder.
 *     security:
 *       - bearerAuth: []
 */
router.post('/auth/sessions/logout-others', authenticateJWT, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user!.sid) {
      throw new BadRequestError('Bu access token bir oturum kimliği (sid) taşımıyor — lütfen yeniden giriş yapın.', { error: 'NO_SESSION_CONTEXT' });
    }
    const closed = await revokeOtherSessions(req.user!.userId, req.user!.sid);
    await auditSessionRevocation(req.user!.userId, { scope: 'OTHERS', keptSessionId: req.user!.sid, closedCount: closed, by: req.user!.userId });
    res.json({ success: true, message: `${closed} oturum kapatıldı.`, data: { closedCount: closed } });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /auth/sessions/{sessionId}:
 *   delete:
 *     summary: Belirli Bir Oturumu Uzaktan Kapat (AUTH-208)
 *     description: >
 *       Oturumun tüm refresh token'larını iptal eder ve 15 dk boyunca access
 *       token'ını da deny-list'e alır. `?userId=` ile yetkili, başka bir
 *       kullanıcının oturumunu kapatabilir.
 *     security:
 *       - bearerAuth: []
 */
router.delete('/auth/sessions/:sessionId', authenticateJWT, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const targetUserId = await resolveSessionTargetUserId(req);
    const count = await revokeSession(targetUserId, req.params.sessionId);
    if (count === 0) {
      throw new NotFoundError('Böyle bir aktif oturum bulunamadı.', { error: 'SESSION_NOT_FOUND' });
    }
    await auditSessionRevocation(targetUserId, {
      scope: 'SINGLE',
      sessionId: req.params.sessionId,
      revokedTokenCount: count,
      by: req.user!.userId,
      self: targetUserId === req.user!.userId
    });
    res.json({ success: true, message: 'Oturum kapatıldı.', data: { sessionId: req.params.sessionId, revokedTokenCount: count } });
  } catch (error: any) {
    next(error);
  }
});

export default router;
