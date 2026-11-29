import { UnauthorizedError } from '../../../utils/errors';
import { verifyPassword, hashPassword } from '../../../utils/password';
import { writeAuditLog } from '../../../utils/auditLog';
import { withTenant } from '../../withTenant';

// ============================================================================
// AUTH-204: ZORUNLU PAROLA DEĞİŞTİRME
// ============================================================================

/**
 * Mevcut parolayı doğrulayıp yenisiyle değiştirir; must_change_password ve
 * temp_password_expires_at'ı temizler (artık geçici bir parola değil).
 * Mevcut parola yanlışsa UnauthorizedError fırlatır — bu, birinin çalınmış
 * bir access token ile parolayı ele geçirmek için kaba kuvvet denemesini
 * (mevcut parolayı bilmeden) engeller.
 */
export async function changeOwnPassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
  return withTenant(async (client) => {
    const result = await client.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
    if (result.rows.length === 0) throw new UnauthorizedError('Kullanıcı bulunamadı.');

    const isValid = await verifyPassword(result.rows[0].password_hash, currentPassword);
    if (!isValid) throw new UnauthorizedError('Mevcut parola hatalı.');

    const newHash = await hashPassword(newPassword);
    await client.query(
      'UPDATE users SET password_hash = $1, must_change_password = FALSE, temp_password_expires_at = NULL WHERE id = $2',
      [newHash, userId]
    );

    // AUTH-203: parolanın KENDİSİ (ne eskisi ne yenisi) hiçbir zaman yazılmaz
    // — beforeValue/afterValue burada hiç geçilmiyor, yalnızca "değişti"
    // olayının kendisi kaydediliyor.
    await writeAuditLog(client, {
      action: 'PASSWORD_CHANGED',
      targetType: 'user',
      targetId: userId
    });
  });
}

// ============================================================================
// AUTH-208: OTURUM KAPATMA DENETİM KAYDI
// ============================================================================

/**
 * AUTH-208 AC: "Oturum kapatma işlemi audit log'a yazılmalıdır."
 * Oturum uçları authenticateJWT arkasında olduğundan tenant context (RLS)
 * mevcuttur — writeAuditLog aynı transaction'da çalışır.
 */
export async function auditSessionRevocation(
  targetUserId: string,
  detail: Record<string, unknown>
): Promise<void> {
  await withTenant(async (client) => {
    await writeAuditLog(client, {
      action: 'SESSION_REVOKED',
      targetType: 'auth_session',
      targetId: targetUserId,
      afterValue: detail
    });
  });
}
