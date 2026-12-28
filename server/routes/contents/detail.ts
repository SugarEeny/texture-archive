import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import path from 'path';
import { formatContentDetail } from '../../helpers/contentMapper';
import { contentDetailInclude } from '../../helpers/contentIncludes';
import { requireUserId, isAdminRequest } from '../../helpers/requestUser';
import { isContentVisible, type AccessScope } from '../../helpers/contentScope';
import { canSeeAdultTags } from '../../helpers/tagScope';
import { requireScope } from '../../middleware/accessScope';
import {
  isArchiveFile,
  getArchiveEntries,
  parseFileIndexParam
} from '../../helpers/archiveEntries';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { toAbsoluteContentPath } from '../../helpers/storage';
import { buildVariantGroup } from '../../helpers/variantGroup';
import { resolveSeries, type CompletionListItem } from '../../helpers/resolveCompletionLists';
import { getUploadPhase } from '../../helpers/uploadTasks/busyContents';
import { loadItemProgress, type ItemProgress } from '../../helpers/loadItemProgress';
import { loadRelationsPayload } from '../../helpers/contentRelations/loadRelationsPayload';

/** 「同じシリーズの作品」に出す件数 */
const RELATED_SERIES_LIMIT = 10;

/** シリーズの兄弟作品。巻数（resolveSeries 由来）に閲覧者ごとの進捗を足したもの */
type SeriesItem = CompletionListItem & ItemProgress;

/**
 * 同一シリーズの兄弟作品を、閲覧者の進捗つきで取得する（シリーズ未設定なら空配列）。
 *
 * 並び順・maturity 制限・サムネイル整形は resolveSeries に任せる（読了オーバーレイの
 * series リストと共有している規則なので、複製すると片方だけ直る事故になる）。
 * 進捗の select は resolveSeries 側の ITEM_SELECT には足さずここに置く。あちらは
 * GET /contents/:id/completion-lists も通るため、足すと関係の無い API まで太る。
 */
async function loadRelatedSeries(
  db: PrismaClient,
  content: { id: number; seriesId: number | null },
  scope: AccessScope,
  userId: string
): Promise<SeriesItem[]> {
  // 棚として並べるので今開いている巻も含める（どこにいるかが分かる）
  const items = await resolveSeries(db, content, RELATED_SERIES_LIMIT, scope, {
    includeSelf: true
  });
  // 可視性の絞り込みは resolveSeries が済ませているので、ここは id 指定で進捗だけ足す
  const progress = await loadItemProgress(
    db,
    items.map((i) => i.id),
    userId
  );
  return items.map((item) => ({
    ...item,
    progressPercent: progress.get(item.id)?.progressPercent ?? 0,
    isCompleted: progress.get(item.id)?.isCompleted ?? false
  }));
}

export function createContentsDetailRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/contents/:id/archive-entries',
    asyncHandler(async (req, res) => {
      // 検証を DB 引きより先に置く。壊れたクエリで作品を読みに行く意味が無い
      const selection = parseFileIndexParam(req.query.fileIndex);
      if (selection.mode === 'invalid') {
        throw new HttpError(400, 'fileIndex must be a non-negative integer');
      }

      const id = parseInt(req.params.id as string, 10);
      const content = await db.content.findUnique({
        where: { id },
        select: { path: true, contentFiles: { select: { fileIndex: true, fileName: true } } }
      });
      if (!content) throw new HttpError(404, 'Content not found');
      if (!content.path) {
        res.json({ files: [] });
        return;
      }

      const archiveFiles = content.contentFiles.filter(
        (f) => f.fileName && isArchiveFile(f.fileName)
      );
      // 存在しない fileIndex / アーカイブでないスロットは空配列。404 にしない —
      // 全件版が非アーカイブのスロットを黙って落としているので、1 件版だけ
      // 「無い」をエラーにすると同じ状況の返り方が二通りになる
      const targets =
        selection.mode === 'single'
          ? archiveFiles.filter((f) => f.fileIndex === selection.fileIndex)
          : archiveFiles;
      // Promise.all は入力順を保持するため出力順は従来と同一
      const files = await Promise.all(
        targets.map(async (f) => ({
          fileIndex: f.fileIndex,
          entries: await getArchiveEntries(
            path.join(toAbsoluteContentPath(dataDir, content.path!), f.fileName!)
          )
        }))
      );
      res.json({ files });
    })
  );

  router.get(
    '/contents/:id',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      const userId = requireUserId(req);
      const scope = requireScope(req);
      const content = await db.content.findUnique({
        where: { id },
        include: contentDetailInclude(userId, scope),
        // 紹介文は長文なので全体 omit。詳細だけ解除する
        omit: { description: false }
      });

      if (!content) {
        throw new HttpError(404, 'Content not found');
      }

      // 付加情報は互いに独立のため並列取得する
      const [relatedSeries, rawVariants, uploadState, relationsPayload] = await Promise.all([
        loadRelatedSeries(db, content, scope, userId),
        buildVariantGroup(db, content, { withFiles: true }),
        getUploadPhase(db, id),
        loadRelationsPayload(db, id, scope, userId)
      ]);
      // buildVariantGroup は where を持たないためメモリ上で制限を適用する
      const variantGroup = rawVariants.filter((m) =>
        isContentVisible(scope, m.maturityRatingId ?? null)
      );
      const detailData = formatContentDetail(content, isAdminRequest(req), canSeeAdultTags(scope));
      res.json({ ...detailData, relatedSeries, variantGroup, uploadState, ...relationsPayload });
    })
  );

  return router;
}
