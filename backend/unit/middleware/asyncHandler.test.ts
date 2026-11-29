import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { asyncHandler } from '../../src/middleware/asyncHandler';

const flush = () => new Promise((resolve) => setImmediate(resolve));
const req = {} as Request;

describe('asyncHandler', () => {
  it('reddedilen promise hatasını AYNEN next\'e iletir (istek asılı kalmaz)', async () => {
    const error = new Error('db kapalı');
    const next = vi.fn();
    asyncHandler(async () => { throw error; })(req, {} as Response, next as NextFunction);
    await flush();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(error);
  });

  it('ilk await\'ten ÖNCEKİ senkron hatayı da yakalar', async () => {
    const next = vi.fn();
    asyncHandler(async (r) => { (r as any).user.role.length; })(req, {} as Response, next as NextFunction);
    await flush();
    expect(next.mock.calls[0][0]).toBeInstanceOf(TypeError);
  });

  it('başarılı handler\'da next çağrılmaz; req ve res aynı nesnelerdir', async () => {
    const next = vi.fn();
    const res = { json: vi.fn() } as unknown as Response;
    const seen: Request[] = [];
    asyncHandler(async (r, s) => { seen.push(r); s.json({ ok: true }); })(req, res, next as NextFunction);
    await flush();
    expect(seen[0]).toBe(req);
    expect(res.json).toHaveBeenCalledWith({ ok: true });
    expect(next).not.toHaveBeenCalled();
  });
});
