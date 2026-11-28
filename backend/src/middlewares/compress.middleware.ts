import { Request, Response, NextFunction } from 'express';
import zlib from 'zlib';

/**
 * Lightweight zero-dependency gzip compression middleware for JSON/text API responses > 1KB.
 */
export function compressResponse(req: Request, res: Response, next: NextFunction) {
  const acceptEncoding = req.headers['accept-encoding'] || '';
  if (!acceptEncoding.includes('gzip')) {
    return next();
  }

  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    const jsonStr = JSON.stringify(body);
    if (jsonStr.length < 1024) {
      return originalJson(body);
    }

    zlib.gzip(Buffer.from(jsonStr, 'utf8'), (err, compressed) => {
      if (err || res.headersSent) {
        return originalJson(body);
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Vary', 'Accept-Encoding');
      res.send(compressed);
    });
    return res;
  }) as any;

  next();
}
