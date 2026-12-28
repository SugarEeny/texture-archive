// ComicInfo.xml を cbz へ実際に書き込む口。HTTP の関心（形の検証・応答コード）だけを持ち、
// 書き込みの実体は `helpers/comicInfo/applyComicInfoWrite.ts` にある（判別ユニオンを返す）。
// 読み取り専用のプレビュー（comicInfoPreview.ts）とは別ファイル（Phase 3 で肥大化させないため）。
import { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import {
  applyComicInfoWrite,
  type ApplyComicInfoWriteResult
} from '../../helpers/comicInfo/applyComicInfoWrite';

const bodySchema = z.object({ overwriteForeign: z.boolean().optional() }).strict();

type FailedResult = Extract<ApplyComicInfoWriteResult, { ok: false }>;

/** 書き込めなかった理由を HTTP ステータス・メッセージへ写す */
function toHttpError(result: FailedResult): HttpError {
  switch (result.reason) {
    case 'not-found':
      return new HttpError(404, 'Content not found');
    case 'unsupported':
      return new HttpError(400, 'この作品には ComicInfo.xml を書き込めません');
    case 'multi-file':
      return new HttpError(400, '複数ファイルの作品には書き込めません');
    case 'no-pages':
      return new HttpError(400, 'ページがありません');
    case 'page-count-mismatch':
      return new HttpError(400, 'DB のページ数と実体の画像枚数が一致しません');
    case 'processing':
      return new HttpError(409, '作品がアップロード中です。完了するまで書き込めません。');
    case 'busy':
      return new HttpError(409, '他の書き込み処理が進行中です。しばらくして再度お試しください。');
    case 'write-failed':
      return new HttpError(500, result.message ?? 'ComicInfo.xml の書き込みに失敗しました');
  }
}

export function createContentsComicInfoWriteRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.put(
    '/contents/:id/comic-info',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');

      let body: z.infer<typeof bodySchema>;
      try {
        body = bodySchema.parse(req.body ?? {});
      } catch (e) {
        if (e instanceof z.ZodError) throw new HttpError(400, '入力内容に不備があります');
        throw e;
      }

      const result = await applyComicInfoWrite(db, id, dataDir, {
        overwriteForeign: body.overwriteForeign
      });

      if (!result.ok) throw toHttpError(result);

      if (result.status === 'skipped-foreign') {
        res.json({ status: 'skipped-foreign' });
        return;
      }
      if (result.status === 'skipped-up-to-date') {
        // この口では skipIfUpToDate を渡さないので到達しない（判別ユニオンの網羅性のためだけの分岐。
        // フロントの契約に到達しない状態を足さない）
        throw new HttpError(500, '想定外の結果です');
      }

      res.json({
        status: 'written',
        writtenHash: result.writtenHash,
        writtenAt: result.writtenAt.toISOString(),
        fileSize: result.fileSize,
        existingBefore: result.existingBefore
      });
    })
  );

  return router;
}
