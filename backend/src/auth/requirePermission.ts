/**
 * İzin tabanlı yetki kontrolü. Endpoint "kimin" girebileceğini değil,
 * "ne yapıldığını" söyler; hangi rolün bu izne sahip olduğu roles.ts'ten
 * (kalıtım dahil) çözülür. authenticateJWT'den SONRA kullanılmalı.
 *
 *   router.get('/companies', authenticateJWT, requirePermission('companies.view'), ...)
 */
import type { Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import type { Permission } from './permissions';
import { hasPermission } from './resolvePermissions';
import { tagAuthz } from './authzMeta';

export function requirePermission(permission: Permission) {
  const middleware = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Kullanıcı kimliği doğrulanamadı.'
      });
    }

    if (!hasPermission(req.user.role, permission)) {
      return res.status(403).json({
        success: false,
        error: 'FORBIDDEN',
        message: `Yetkisiz erişim. Bu işlemi gerçekleştirme yetkiniz bulunmamaktadır. (Gerekli izin: ${permission})`
      });
    }

    next();
  };
  return tagAuthz(middleware, { kind: 'permission', permission });
}