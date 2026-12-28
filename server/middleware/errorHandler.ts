import type { ErrorRequestHandler } from 'express';
import { HttpError } from '../helpers/HttpError';
import { logger } from '../helpers/logger';

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, ...(err.extra ?? {}) });
    return;
  }
  if ((err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON' });
    return;
  }
  // body-parser がボディのサイズ上限超過で投げる。クライアント起因なので 500 にせずログも汚さない
  if ((err as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({ error: 'リクエストのデータサイズが大きすぎます' });
    return;
  }
  logger.error('errorHandler', `${req.method} ${req.path}`, err);
  res.status(500).json({ error: 'Internal server error' });
};
