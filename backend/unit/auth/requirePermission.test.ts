import { describe, it, expect, vi } from 'vitest';
import { requirePermission } from '../../src/auth/requirePermission';
import { authzMetaOf } from '../../src/auth/authzMeta';

/** Express Response yerine: çağrıları kaydeden, zincirlenebilen sahte nesne. */
function fakeRes() {
  const res: any = {};
  res.status = vi.fn(() => res); // res.status(403).json(...) zinciri için kendini döndürür
  res.json = vi.fn(() => res);
  return res;
}

/** Middleware'i sahte req/res/next ile çalıştırır, sonucu inceleyebilmek için döndürür. */
function run(req: any, permission: Parameters<typeof requirePermission>[0] = 'companies.view') {
  const res = fakeRes();
  const next = vi.fn();
  requirePermission(permission)(req, res, next);
  return { res, next };
}

describe('requirePermission', () => {
  it('izni olan rol geçer: next çağrılır, cevap yazılmaz', () => {
    const { res, next } = run({ user: { role: 'SUPER_ADMIN' } });

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('izni olmayan rol 403 FORBIDDEN alır, next çağrılmaz', () => {
    const { res, next } = run({ user: { role: 'PUMP_OPERATOR' } });

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false, error: 'FORBIDDEN' }));
  });

  it('req.user yoksa 401 UNAUTHORIZED, next çağrılmaz', () => {
    const { res, next } = run({});

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false, error: 'UNAUTHORIZED' }));
  });

  it.each(['HACKER', 'toString', '__proto__', ''])('bilinmeyen rol "%s" → 403 (varsayılan ret)', (role) => {
    const { res, next } = run({ user: { role } });

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('403 mesajı eksik izni söyler', () => {
    const { res } = run({ user: { role: 'SITE_MANAGER' } }, 'system.view');

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('system.view') })
    );
  });

  it('döndürdüğü middleware snapshot için etiketlenir', () => {
    expect(authzMetaOf(requirePermission('system.view'))).toEqual({ kind: 'permission', permission: 'system.view' });
  });

  it('etiketlenmemiş fonksiyonun meta bilgisi yoktur', () => {
    expect(authzMetaOf(() => {})).toBeUndefined();
  });
});