import type { RequestHandler } from 'express';
import { requiredScopeFor } from '../helpers/apiScopeRules';

/**
 * API キーのスコープ判定。**`createWriteGuard` の前**に置く。
 *
 * `req.apiKey` が無い＝Cookie セッションなので**素通し**する。既存 UI の権限は
 * 今までどおり role（writeGuard / requireAdmin）と視聴制限だけで決まり、
 * この層を足したことによる挙動変化が無い。
 *
 * キー経由のときだけ「そのパスが要求するスコープをキーが持っているか」を見る。
 * writeGuard より前に置くのが要点で、両方を通らないと先へ進めないため
 * 実効権限が自動的に **「持ち主の role で許されること ∩ キーのスコープ」** の
 * 交差になる（どちらか一方を緩めても権限は広がらない）。
 *
 * ルール表に無いパスは `null` が返るので **403（fail-closed）**。新しい
 * エンドポイントをルール表へ書き忘れても、権限の穴ではなく
 * 「キーからは使えない」側へ倒れる。
 */
export function createApiScopeGuard(): RequestHandler {
  return (req, res, next) => {
    if (!req.apiKey) {
      next();
      return;
    }
    const required = requiredScopeFor(req.method, req.path);
    if (!required) {
      res.status(403).json({ error: 'この API は API キーでは利用できません' });
      return;
    }
    if (!req.apiKey.scopes.includes(required)) {
      res.status(403).json({ error: `このキーには ${required} の権限がありません` });
      return;
    }
    next();
  };
}
