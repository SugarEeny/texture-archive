import type { Request } from 'express';
import { HttpError } from './HttpError';

/**
 * 認証済みユーザー ID を取り出す。
 *
 * `/api` 配下は requireAuth を通っているので実際には常に存在するが、
 * 型上は `req.user?: ...` なので各ルートで `!` を撒くとガード漏れに気付けない。
 * 取得口をここに集約し、万一 undefined なら 401 で落とす。
 */
export function requireUserId(req: Request): string {
  const id = req.user?.id;
  if (!id) throw new HttpError(401, '認証が必要です');
  return id;
}

/** admin は視聴制限・購入情報の対象外になるため、判定もここに集約する */
export function isAdminRequest(req: Request): boolean {
  return req.user?.role === 'admin';
}
