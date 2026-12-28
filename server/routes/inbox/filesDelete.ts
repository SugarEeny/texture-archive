import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { parseCollectedId } from './collectedDto';
import { removeFileSetDir } from '../../helpers/inbox/files/fileSetDisk';

/**
 * `DELETE /inbox/collected/:id/files?setId=` — 人が完了済みの束を捨てる（行ごと消す。
 * 取り込み済みでも消してよい — ユーザー承認済み D5「人が捨てた束に印を残さない」。行を
 * 消すと次の再投函で同じ宣言が新しい束として受け直せる）。
 *
 * 認可はルータ先頭の requireAdmin（`index.ts`）に乗るが、`apiScopeRules.ts` には
 * 総称規則に黙って乗らず明示の行を足す（`resolved.ts` と同じ流儀）。この口は総称
 * すら無い（既存の `DELETE ^/inbox/collected/\d+$` は末尾 `$` でこの URL に一致しない）ので、
 * 明示しないと fail-closed で 403 のまま。
 */
export function registerCollectedFilesDeleteRoute(
  router: Router,
  db: PrismaClient,
  dataDir: string
) {
  router.delete(
    '/inbox/collected/:id/files',
    asyncHandler(async (req, res) => {
      const id = parseCollectedId(req.params.id);
      if (id === null) throw new HttpError(404, '採録が見つかりません');
      const collected = await db.collectedMetadata.findUnique({
        where: { id },
        select: { id: true }
      });
      if (!collected) throw new HttpError(404, '採録が見つかりません');

      // 同じ「10進の非負整数のみ」なので parseCollectedId を使い回す（setId も束の行 id）
      const setId = parseCollectedId(req.query.setId);
      if (setId === null) throw new HttpError(400, 'setId を指定してください');

      // 同じ採録に kind ごとの complete が複数ありうるので、setId で対象を決める。
      // 受信途中の束はここでは対象外（complete しか探していない）。complete は在るが setId の
      // ものが無いのは、消そうとした束が既に入れ替わった（再投函で新しい束が届いた）ケースなので、
      // 新しい束を誤って消さないよう 409 で止める
      const complete = await db.collectedFileSet.findFirst({
        where: { id: setId, collectedId: id, state: 'complete' }
      });
      if (!complete) {
        const anyComplete = await db.collectedFileSet.count({
          where: { collectedId: id, state: 'complete' }
        });
        if (anyComplete === 0) throw new HttpError(404, '完了済みの作品ファイルがありません');
        throw new HttpError(409, '指定した作品ファイルは既に入れ替わっています');
      }

      // 削除も id/collectedId/state を条件に含める（findUnique と delete の間で入れ替わっても
      // 誤って新しい束を消さない）。消せた時だけディレクトリも消す
      const deleted = await db.collectedFileSet.deleteMany({
        where: { id: setId, collectedId: id, state: 'complete' }
      });
      if (deleted.count > 0) await removeFileSetDir(dataDir, setId);

      res.status(204).end();
    })
  );
}
