/**
 * Yetki kontrolü OLMAYAN, giriş yapmış HER kullanıcıya açık uçlar.
 *
 * authenticateJWT olup authorizeRoles/requirePermission olmayan her uç
 * burada GEREKÇESİYLE listelenmek zorundadır; aksi halde
 * `npm run authz:check` kırmızı olur. Yeni bir ucu buraya eklemek bir
 * güvenlik kararıdır — kod incelemesinde ayrıca bakılmalı.
 *
 * Veri kapsamı (firma/şantiye) bu listenin konusu değildir; onu RLS ve
 * servis katmanı sağlar. Bu liste yalnızca "hangi ROL" sorusunu yanıtlar.
 */
const SELF = 'Kullanıcının kendi hesabı/oturumu/bildirimleri';
const TENANT_INFO = 'Firmanın temel bilgisi; arayüzün açılışında her rol için gerekli';
const REVIEW = 'GÖZDEN GEÇİRİLECEK (Adım 8): operasyon verisi her role (DRIVER dahil) açık';

export const AUTH_ONLY_ROUTES: Readonly<Record<string, string>> = {
  // ── Kişisel ──────────────────────────────────────────────
  'GET /auth/me': SELF,
  'POST /auth/change-password': SELF,
  'GET /auth/2fa/status': SELF,
  'GET /auth/sessions': SELF,
  'DELETE /auth/sessions/:sessionId': SELF,
  'POST /auth/sessions/logout-others': SELF,
  'GET /notifications': SELF,
  'POST /notifications/:id/read': SELF,
  'GET /notifications/mute': SELF,
  'POST /notifications/mute': SELF,
  'GET /notifications/preferences': SELF,
  'PUT /notifications/preferences': SELF,

  // ── Firma bilgisi ────────────────────────────────────────
  'GET /companies/me': TENANT_INFO,
  'GET /tenant-info': TENANT_INFO,
  'GET /sites': TENANT_INFO,
  'GET /sites/details': TENANT_INFO,
  'POST /taxpayers/validate': 'VKN/TCKN biçim doğrulaması; veri döndürmez',

  // ── Gözden geçirilecek ───────────────────────────────────
  'GET /cross-site-permissions': REVIEW,
  'GET /drivers': REVIEW,
  'GET /quotas/:id/balance': REVIEW,
  'GET /reports': REVIEW,
  'GET /reports/:reportId': REVIEW,
  'GET /reports/:reportId/export': REVIEW,
  'GET /tanks': REVIEW,
  'GET /tanks/:id/volume': REVIEW,
  'GET /transactions': REVIEW,
  'GET /transactions/:id/e-irsaliye': REVIEW,
  'GET /transactions/export': REVIEW,
  'GET /vehicles': REVIEW,
  'GET /vehicles/:id/assignment-history': REVIEW,
};