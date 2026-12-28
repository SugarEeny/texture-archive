import type { RequestHandler } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { HttpError } from '../helpers/HttpError';
import { getUploadPhase } from '../helpers/uploadTasks/busyContents';

/**
 * 処理中でも通す GET / HEAD のパス（`/api/contents/:id` から見た req.path）。
 * 作品の情報（本体）だけ。ファイルの中身を読む口ではないため。
 * サムネイルの GET は `/api/media/:id/thumbnail` が配るので、このガードの外にある。
 * 通すものを列挙する（fail-closed）。ファイルを読む口が増えても黙って開かない。
 */
const ALLOWED_WHILE_BUSY_PATHS: readonly string[] = ['', '/'];

/**
 * アップロード中・finalize 中の作品への読み取り（GET / HEAD）を 409 で止める
 * （作品本体の情報は通す。ALLOWED_WHILE_BUSY_PATHS）。
 *
 * 作品がまだ完成していない間にページ画像や詳細を読むと、欠けたファイルや途中の状態を返す。
 * 書き込み系（finalize・abort・PUT・サムネ送信）は止めない（処理そのものを進める経路のため）。
 * admin も含め全員に効かせる。id が整数でないパス（/contents/count 等）は素通し。
 * 判定はキャッシュ済みの集合を引くだけ（helpers/uploadTasks/busyContents.ts）。
 */
export function createContentBusyGuard(db: PrismaClient): RequestHandler {
  return (req, _res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const raw = req.params.id;
    const id = Number(raw);
    if (!raw || !Number.isInteger(id)) {
      next();
      return;
    }
    getUploadPhase(db, id)
      .then((phase) =>
        next(
          phase !== null && !ALLOWED_WHILE_BUSY_PATHS.includes(req.path)
            ? new HttpError(409, 'アップロード中のため開けません')
            : undefined
        )
      )
      .catch(next);
  };
}
