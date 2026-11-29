import { Router, Response, Request, NextFunction } from 'express';
import { changeOwnPassword } from '../../db/tenantDb';
import { getCompanyLicenseSnapshot, getUserTotp } from '../../db/adminDb';
import { validateRequest } from '../../middleware/validateMiddleware';
import { loginSchema, forgotPasswordSchema, resetPasswordSchema, changePasswordSchema } from '../../schemas/authSchema';
import { config } from '../../config/env';
import { requestPasswordReset, finalizePasswordReset } from '../../services/passwordResetService';
import { verifyPassword } from '../../utils/password';
import { pool } from '../../db/postgresPool';
import {
  JwtUserPayload,
  UserRole,
  generatePendingTwoFactorToken,
  generateRefreshToken,
  generateAccessToken,
  rotateRefreshToken,
  revokeRefreshToken
} from '../../services/tokenService';
import { authenticateJWT, AuthenticatedRequest } from '../../middleware/authMiddleware';
import {
  loginRateLimiter,
  refreshRateLimiter,
  passwordResetPerHourLimiter,
  passwordResetPerMinuteLimiter,
  passwordResetSubmitLimiter
} from '../../middleware/rateLimitMiddleware';
import { checkLockout, recordFailedLogin, clearFailedLogins } from '../../services/accountLockoutService';
import { REQUIRED_2FA_ROLES } from '../shared/accessRules';

const router = Router();

/** AUTH-209: checkLockout/recordFailedLogin'in 3 çağrı noktasında da aynı 423 yanıtı üretmesi için. */
function respondAccountLocked(res: Response, remainingSeconds: number | undefined): void {
  res.status(423).json({
    success: false,
    error: 'ACCOUNT_LOCKED',
    message: `Çok fazla hatalı giriş denemesi nedeniyle hesap geçici olarak kilitlendi. Yaklaşık ${Math.ceil((remainingSeconds || 0) / 60)} dakika sonra tekrar deneyin.`
  });
}

/**
 * POST /api/v1/auth/login
 * User login querying PostgreSQL database, Argon2id verification, and JWT Token issuance
 */
router.post(
  '/auth/login',
  loginRateLimiter,
  validateRequest({ body: loginSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    const { username, password } = req.body;
    const lowerUser = username.trim().toLowerCase();

    try {
      // AUTH-209: hesap kilitliyse Argon2id'nin ~ms mertebesindeki CPU
      // maliyetine hiç girmeden erken çık — kilitli bir hesaba karşı hızlı
      // art arda istek atmak login ucunu bir DoS vektörüne çevirmesin.
      // Var olmayan bir kullanıcı adı da aynı yolu izler (aşağıdaki
      // recordFailedLogin çağrıları) — "kilitli" ile "yanlış şifre" yanıtları
      // arasındaki fark hangi kullanıcı adlarının gerçekten var olduğunu
      // sızdırmamalı.
      const lockStatus = await checkLockout(lowerUser);
      if (lockStatus.locked) {
        return respondAccountLocked(res, lockStatus.remainingSeconds);
      }

      // Query PostgreSQL Database users table
      const dbRes = await pool.query(
        'SELECT id, tenant_id, username, password_hash, role, site_name, must_change_password, temp_password_expires_at FROM users WHERE LOWER(username) = $1',
        [lowerUser]
      );

      if (dbRes.rows.length === 0) {
        const afterFailure = await recordFailedLogin(lowerUser);
        if (afterFailure.locked) {
          return respondAccountLocked(res, afterFailure.remainingSeconds);
        }
        return res.status(401).json({
          success: false,
          error: 'INVALID_CREDENTIALS',
          message: 'Girilen kullanıcı adı veya şifre hatalı.'
        });
      }

      const dbUser = dbRes.rows[0];

      // Verify Argon2id password hash against stored DB hash
      const isValidPassword = await verifyPassword(dbUser.password_hash, password);
      if (!isValidPassword) {
        const afterFailure = await recordFailedLogin(lowerUser);
        if (afterFailure.locked) {
          return respondAccountLocked(res, afterFailure.remainingSeconds);
        }
        return res.status(401).json({
          success: false,
          error: 'INVALID_CREDENTIALS',
          message: 'Girilen kullanıcı adı veya şifre hatalı.'
        });
      }

      await clearFailedLogins(lowerUser);

      // ARCH-108 AC: "dondurulmuş tenant'ların kullanıcıları KİMLİK
      // DOĞRULAYAMAMALI" — authMiddleware.ts'teki kontrol yalnızca ZATEN
      // var olan bir access token'ı reddeder; buradaki kontrol olmasa
      // dondurulmuş bir tenant'ın kullanıcısı YENİ bir token alıp o kontrolü
      // (LICENSE_GATE_ALLOWLIST'teki /auth/me gibi uçlar hariç) atlayamasa
      // bile en azından YENİ oturum açabilirdi — bu ikisi tamamlayıcıdır.
      // SUPER_ADMIN muaf (authMiddleware'deki AYNI gerekçe).
      if (dbUser.role !== 'SUPER_ADMIN') {
        const license = await getCompanyLicenseSnapshot(dbUser.tenant_id);
        if (license && (license.accountStatus === 'DONDURULDU' || license.accountStatus === 'SILME_BEKLIYOR')) {
          return res.status(403).json({
            success: false,
            error: license.accountStatus === 'DONDURULDU' ? 'TENANT_FROZEN' : 'TENANT_PENDING_DELETION',
            message: 'Firmanızın hesabı dondurulmuştur. Giriş için platform yöneticinizle iletişime geçin.'
          });
        }
      }

      // AUTH-204: geçici parola 72 saat sonra geçersiz olur (bkz.
      // db/tenantDb.ts createSiteWithManager) — parola doğru olsa bile süresi
      // dolmuş bir geçici parolayla giriş reddedilir; kullanıcı şirket
      // yöneticisinden yeni bir şantiye/hesap oluşturulmasını istemelidir
      // (henüz kendi kendine "yeni geçici parola iste" ucu yok).
      if (dbUser.must_change_password && dbUser.temp_password_expires_at && new Date(dbUser.temp_password_expires_at) < new Date()) {
        return res.status(401).json({
          success: false,
          error: 'TEMP_PASSWORD_EXPIRED',
          message: 'Geçici parolanızın süresi doldu. Yeni bir geçici parola için firma yöneticinizle iletişime geçin.'
        });
      }

      const payload: JwtUserPayload = {
        userId: dbUser.id,
        tenantId: dbUser.tenant_id,
        username: dbUser.username,
        role: dbUser.role as UserRole,
        siteName: dbUser.site_name || undefined,
        mustChangePassword: dbUser.must_change_password === true
      };

      // AUTH-207: parola doğru — ama 2FA gerekiyorsa TAM token DEĞİL, yalnızca
      // 5 dk ömürlü bir "kısmi" token dönülür. requires2fa: kullanıcının 2FA'sı
      // zaten kurulu (opt-in, bayraktan bağımsız). requires2faSetup: rol
      // zorunlu (config.TOTP_ENFORCED) ama henüz kurmamış.
      const totpRow = await getUserTotp(dbUser.id);
      if (totpRow?.enabled) {
        return res.json({
          success: true,
          requires2fa: true,
          partialToken: generatePendingTwoFactorToken(dbUser.id, dbUser.tenant_id, 'VERIFY'),
          partialTokenExpiresInSeconds: 300,
          message: 'Parola doğrulandı. İkinci adım: doğrulayıcı uygulamanızdaki 6 haneli kod (POST /auth/2fa/verify).'
        });
      }
      if (REQUIRED_2FA_ROLES.has(dbUser.role) && config.TOTP_ENFORCED) {
        return res.json({
          success: true,
          requires2faSetup: true,
          partialToken: generatePendingTwoFactorToken(dbUser.id, dbUser.tenant_id, 'SETUP'),
          partialTokenExpiresInSeconds: 300,
          message: 'Bu rol için iki adımlı doğrulama zorunludur. POST /auth/2fa/setup ile kurun.'
        });
      }

      // AUTH-208: refresh token ÖNCE üretilir (yeni oturum ailesi) ki access
      // token'a o oturumun sid'i gömülebilsin.
      const newSession = await generateRefreshToken(dbUser.id, dbUser.tenant_id, {
        userAgent: req.headers['user-agent'] ?? null,
        ipAddress: req.ip ?? null
      });
      const refreshToken = newSession.token;
      const accessToken = generateAccessToken({ ...payload, sid: newSession.sessionId });

      res.json({
        success: true,
        message: 'PostgreSQL & Argon2id doğrulaması başarılı. JWT tokenlar üretildi.',
        accessToken,
        refreshToken,
        tokenType: 'Bearer',
        expiresInSeconds: 900,
        user: {
          userId: dbUser.id,
          tenantId: dbUser.tenant_id,
          username: dbUser.username,
          role: dbUser.role,
          siteName: dbUser.site_name || undefined,
          mustChangePassword: dbUser.must_change_password === true
        }
      });
    } catch (err: any) {
      // Diğer uçlarla aynı: globalErrorHandler durum kodunu korur (ör. Redis
      // yazamıyorsa checkLockout'un 503'ü). Önceden HER hata — Redis dahil —
      // 500 "Veritabanı bağlantı hatası" olarak yanlış raporlanıyordu.
      next(err);
    }
  }
);

/**
 * POST /api/v1/auth/refresh
 * Single-use JWT Refresh Token Rotation with Token Reuse Detection
 */
router.post('/auth/refresh', refreshRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
  const { refreshToken } = req.body;

  if (!refreshToken) {
    return res.status(400).json({
      success: false,
      error: 'MISSING_REFRESH_TOKEN',
      message: 'İstek gövdesinde refreshToken alanı zorunludur.'
    });
  }

  try {
    // Resolve the refresh token's real owner from PostgreSQL — rotateRefreshToken
    // calls this with the userId/tenantId taken from the verified token record,
    // so the caller can never dictate whose identity the new tokens carry.
    const newTokens = await rotateRefreshToken(refreshToken, async (userId, tenantId) => {
      const dbRes = await pool.query(
        'SELECT id, tenant_id, username, role, site_name, must_change_password FROM users WHERE id = $1 AND tenant_id = $2',
        [userId, tenantId]
      );
      if (dbRes.rows.length === 0) return null;

      const dbUser = dbRes.rows[0];

      // AUTH-207: zorunlu bir rol 2FA kurmadan (config.TOTP_ENFORCED açıkken)
      // yenileme yapamaz — mevcut oturumun eski access token'ı 15 dk içinde
      // düşer, sonra yeniden login + kurulum akışına girer.
      if (REQUIRED_2FA_ROLES.has(dbUser.role) && config.TOTP_ENFORCED) {
        const t = await getUserTotp(dbUser.id);
        if (!t?.enabled) return null;
      }

      const payload: JwtUserPayload = {
        userId: dbUser.id,
        tenantId: dbUser.tenant_id,
        username: dbUser.username,
        role: dbUser.role as UserRole,
        siteName: dbUser.site_name || undefined,
        // AUTH-204: yeniden okunuyor (eski token'daki değere güvenilmiyor) —
        // parola değiştirildikten sonra rotasyonla basılan yeni token'ın
        // hâlâ eski mustChangePassword:true taşımaması için.
        mustChangePassword: dbUser.must_change_password === true
      };
      return payload;
    }, { userAgent: req.headers['user-agent'] ?? null, ipAddress: req.ip ?? null });

    res.json({
      success: true,
      message: 'Token rotasyonu başarılı. Yeni erişim ve yenileme tokenları üretildi.',
      accessToken: newTokens.accessToken,
      refreshToken: newTokens.refreshToken,
      tokenType: 'Bearer',
      expiresInSeconds: 900
    });
  } catch (err: any) {
    const message: string = err?.message || '';
    const isReuse = message.includes('TOKEN_REUSE_DETECTED');
    const isTokenError = isReuse || message.includes('INVALID_REFRESH_TOKEN') || message.includes('SESSION_REVOKED');
    // #212'den: yalnızca token'a ait bilinen hatalar 401. Postgres/Redis
    // kesintisi gibi beklenmeyen bir hata 401'e çevrilirse (a) istemci
    // oturumu geçersiz sanıp kullanıcıyı çıkarır, (b) ham sürücü mesajı
    // yanıta sızar. Onları global hata yakalayıcıya bırak (traceId + genel
    // mesaj; havuz zaman aşımı → yeniden denenebilir 503).
    if (!isTokenError) return next(err);
    res.status(401).json({
      success: false,
      error: isReuse ? 'TOKEN_REUSE_DETECTED' : 'INVALID_REFRESH_TOKEN',
      message
    });
  }
});

/**
 * @swagger
 * /auth/forgot-password:
 *   post:
 *     summary: Şifre Sıfırlama Talebi (AUTH-206)
 *     description: >
 *       Kullanıcı adı için tek kullanımlık, 30 dk geçerli bir sıfırlama
 *       token'ı üretir (hash'i Redis'te). Kullanıcının var olup olmadığından
 *       BAĞIMSIZ olarak HER ZAMAN aynı 200 mesajı döner (enumeration
 *       koruması). Rate limit: kullanıcı başına 1/dk ve 5/saat. Gerçek
 *       e-posta/SMS iletimi #159'a bağlı — o zamana kadar üretim-dışı
 *       ortamlarda token yanıtta `devResetToken` olarak döner.
 *     security: []
 *     responses:
 *       200:
 *         description: Talep alındı (kullanıcı var olsun olmasın aynı yanıt).
 *       429:
 *         description: Rate limit aşıldı.
 */
router.post(
  '/auth/forgot-password',
  passwordResetPerHourLimiter,
  passwordResetPerMinuteLimiter,
  validateRequest({ body: forgotPasswordSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { username } = req.body as { username: string };
      const resetToken = await requestPasswordReset(username);

      const body: Record<string, unknown> = {
        success: true,
        message: 'Eğer bu kullanıcı adı sistemde kayıtlıysa, şifre sıfırlama talimatları ilgili kanaldan iletilmiştir.'
      };
      // #159 (bildirim kanalı) tamamlanana kadar üretim-DIŞI ortamlarda
      // token'ı doğrudan döndür ki akış uçtan uca kullanılabilir/test
      // edilebilir olsun. Üretimde ASLA sızmaz.
      if (!config.isProduction && resetToken) {
        body.devResetToken = resetToken;
      }
      res.json(body);
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /auth/reset-password:
 *   post:
 *     summary: Şifre Sıfırlamayı Tamamla (AUTH-206)
 *     description: >
 *       Geçerli bir token + yeni parola ile şifreyi günceller. Token TEK
 *       KULLANIMLIK (kullanılır kullanılmaz silinir), 30 dk geçerli.
 *       Başarıda kullanıcının TÜM aktif oturumları (refresh token'ları)
 *       iptal edilir. Geçersiz/kullanılmış token → jenerik 400.
 *     security: []
 *     responses:
 *       200:
 *         description: Parola güncellendi.
 *       400:
 *         description: Geçersiz/süresi dolmuş token veya parola kuralı ihlali.
 *       429:
 *         description: Rate limit aşıldı.
 */
router.post(
  '/auth/reset-password',
  passwordResetSubmitLimiter,
  validateRequest({ body: resetPasswordSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { token, newPassword } = req.body as { token: string; newPassword: string };
      await finalizePasswordReset(token, newPassword);
      res.json({
        success: true,
        message: 'Şifreniz başarıyla güncellendi. Lütfen yeni şifrenizle giriş yapın.'
      });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/auth/logout
 * Revokes current refresh token
 */
router.post('/auth/logout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { refreshToken } = req.body;
    if (refreshToken) {
      await revokeRefreshToken(refreshToken);
    }

    res.json({
      success: true,
      message: 'Oturum kapatıldı ve yenileme tokenı iptal edildi.'
    });
  } catch (error: any) {
    next(error);
  }
});

/**
 * GET /api/v1/auth/me
 * Protected endpoint returning authenticated user profile & roles
 */
router.get('/auth/me', authenticateJWT, (req: AuthenticatedRequest, res: Response) => {
  res.json({
    success: true,
    message: 'Kimlik bilgileri doğrulandı.',
    user: req.user
  });
});

/**
 * POST /api/v1/auth/change-password
 * AUTH-204: hem ilk girişte zorunlu değiştirme hem kullanıcının kendi
 * isteğiyle değiştirmesi için — authenticateJWT'nin
 * PASSWORD_CHANGE_GATE_ALLOWLIST'i bu ucu mustChangePassword=true iken de
 * geçirir. Başarılı değişiklikten sonra mustChangePassword:false taşıyan
 * taze bir token çifti döner — istemcinin yeniden login olmasına gerek yok.
 */
router.post(
  '/auth/change-password',
  authenticateJWT,
  validateRequest({ body: changePasswordSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { currentPassword, newPassword } = req.body;
      await changeOwnPassword(req.user!.userId, currentPassword, newPassword);

      const payload: JwtUserPayload = { ...req.user!, mustChangePassword: false };
      // AUTH-208: parola değişimi sonrası taze token çifti — yeni bir oturum
      // ailesi başlatır (eski refresh token ayrıca rotasyon görmediği için).
      const changeSession = await generateRefreshToken(payload.userId, payload.tenantId, {
        userAgent: req.headers['user-agent'] ?? null,
        ipAddress: req.ip ?? null
      });
      const refreshToken = changeSession.token;
      const accessToken = generateAccessToken({ ...payload, sid: changeSession.sessionId });

      res.json({
        success: true,
        message: 'Parolanız başarıyla güncellendi.',
        accessToken,
        refreshToken,
        tokenType: 'Bearer',
        expiresInSeconds: 900
      });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
