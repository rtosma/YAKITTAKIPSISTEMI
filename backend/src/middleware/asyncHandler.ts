import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Express 4 async handler'ların reddedilen promise'ini YAKALAMAZ: sarılmamış bir hata
 * globalErrorHandler'a hiç ulaşmaz ve istek zaman aşımına kadar asılı kalır. Bu sarmalayıcı
 * her uçta tekrarlanan `try { … } catch (error) { next(error) }` kalıbının yerini alır.
 *
 * Yalnızca hatayı OLDUĞU GİBİ ileten uçlar için: hataya göre farklı yanıt veren (ör. akış
 * başladıktan sonra bağlantıyı kesen) uçlar kendi try/catch'ini korur.
 */
export function asyncHandler<TReq extends Request = Request>(
  handler: (req: TReq, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    handler(req as TReq, res, next).catch(next);
  };
}
