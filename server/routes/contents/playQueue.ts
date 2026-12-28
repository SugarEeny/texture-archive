import { Router } from 'express';
import type { PrismaClient, Prisma } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { requireUserId, isAdminRequest } from '../../helpers/requestUser';
import { requireScope } from '../../middleware/accessScope';
import { withMaturity } from '../../helpers/contentScope';
import { buildContentsWhere } from '../../helpers/filterBuilder';
import { parseSortParam, isListOrderSort } from '../../helpers/sortBuilder';
import { MAX_QUEUE_TRACKS } from '../../helpers/playQueueLimits';
import { PLAYABLE_WHERE } from '../../helpers/playableContent';
import type { PlayQueueTrackDto } from '../../helpers/playlist/schema';
import { resolveListId, resolveSavedFilterRefs } from './listQuery';
import { fetchContentsInListOrder } from './listByListOrder';

/**
 * 「今の絞り込み結果を再生」— 作品一覧と同じ条件で、再生できるトラック列を組んで返す。
 *
 * 一覧のカード payload から組まないのは、`contentMapper/cardProgress.ts` の supplyFiles が
 * `video && contentFiles.length > 1` を要求するため**単一ファイルの動画作品は files が空**で
 * 届くから（意図的な payload 節約なので、そちらは触らない）。
 *
 * where は一覧と同じ3段（下ごしらえ → buildContentsWhere → withMaturity）に
 * 「再生できるか」を AND する。withMaturity を落とすと制限ユーザーのキューに制限作品が
 * 並び、しかも実ファイルは createContentAccessGuard が 404 を返すので全く再生できなくなる。
 */

const SELECT = {
  id: true,
  title: true,
  contentTypeId: true,
  thumbnailPath: true,
  updatedAt: true,
  contentFiles: {
    where: { fileName: { not: null } },
    // 展開ではトラック順が意味を持つ。LIST_INCLUDE_SHAPE の contentFiles は orderBy を
    // 持たないので、ここで必ず明示する
    orderBy: { fileIndex: 'asc' as const },
    select: {
      fileIndex: true,
      fileName: true,
      length: true,
      trackTitle: true,
      trackArtist: true,
      albumName: true,
      originalName: true
    }
  }
} as const;

type PlayableRow = {
  id: number;
  title: string;
  contentTypeId: string;
  thumbnailPath: string | null;
  updatedAt: Date;
  contentFiles: Array<{
    fileIndex: number;
    fileName: string | null;
    length: number | null;
    trackTitle: string | null;
    trackArtist: string | null;
    albumName: string | null;
    originalName: string | null;
  }>;
};

/**
 * 作品の列をトラックの列へ積み上げ、上限で打ち切る。
 *
 * **上限は作品数ではなくトラック数**。`take: 500` を content に掛けると、1作品30トラックの
 * 音声作品が並んだ場合 15,000 トラックになる。
 */
export function flattenPlayableTracks(
  rows: PlayableRow[],
  limit = MAX_QUEUE_TRACKS
): { tracks: PlayQueueTrackDto[]; truncated: boolean } {
  const tracks: PlayQueueTrackDto[] = [];
  for (const row of rows) {
    const kind = row.contentTypeId === 'video' ? 'video' : 'audio';
    const version = row.updatedAt.toISOString();
    for (const f of row.contentFiles) {
      if (tracks.length >= limit) return { tracks, truncated: true };
      tracks.push({
        contentId: row.id,
        fileIndex: f.fileIndex,
        fileName: f.fileName,
        kind,
        durationMs: f.length,
        contentTitle: row.title,
        thumbnailUrl: row.thumbnailPath ? `/api/media/${row.id}/thumbnail` : null,
        version,
        trackTitle: f.trackTitle,
        trackArtist: f.trackArtist,
        albumName: f.albumName,
        originalName: f.originalName
      });
    }
  }
  return { tracks, truncated: false };
}

/**
 * `ids=3,1,2` クエリを検証してカンマ区切りの正の整数配列へ変換する。
 * 重複は最初の出現だけ残す（並び順は「選んだ順」の代理としてそのまま使う）。
 */
export function parseQueueIds(raw: string): number[] {
  if (!raw.trim()) {
    throw new HttpError(400, 'ids を指定してください');
  }
  const parts = raw.split(',');
  if (parts.length > 1000) {
    throw new HttpError(400, 'ids は1000件までしか指定できません');
  }
  const ids: number[] = [];
  const seen = new Set<number>();
  for (const part of parts) {
    const trimmed = part.trim();
    if (!/^\d+$/.test(trimmed) || Number(trimmed) <= 0) {
      throw new HttpError(400, 'ids は正の整数をカンマ区切りで指定してください');
    }
    const n = Number(trimmed);
    if (!seen.has(n)) {
      seen.add(n);
      ids.push(n);
    }
  }
  return ids;
}

/** DB から取得した行を ids の順へ並べ替える。where で落ちた（存在しない）id は自然に消える */
export function orderRowsByIds<T extends { id: number }>(rows: T[], ids: number[]): T[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.map((id) => byId.get(id)).filter((row): row is T => row !== undefined);
}

export function createContentsPlayQueueRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/contents/play-queue',
    asyncHandler(async (req, res) => {
      // 削除済み作品を再生する意味が無く、かつ一覧側の assertTrashReadable を
      // 複製しないと非 admin がここから削除済みを列挙できてしまう
      if (req.query.trash === 'true') {
        throw new HttpError(400, 'ゴミ箱の作品は再生できません');
      }

      const userId = requireUserId(req);
      const scope = requireScope(req);
      const query = req.query as Record<string, unknown>;

      // ids 指定は「選んだ作品」を展開する経路。選択は画面の絞り込みを変えても残るため、
      // 絞り込み（ct / タグ / q / リスト等）は一切使わず、基本条件（削除済み除外等）と
      // withMaturity・PLAYABLE_WHERE だけを AND する
      if (typeof query.ids === 'string') {
        const ids = parseQueueIds(query.ids);
        const base = withMaturity(buildContentsWhere({}, userId, isAdminRequest(req)), scope);
        const where: Prisma.ContentWhereInput = {
          AND: [base, PLAYABLE_WHERE, { id: { in: ids } }]
        };
        const rows = await db.content.findMany({ where, select: SELECT });
        const ordered = orderRowsByIds(rows as PlayableRow[], ids);
        const { tracks, truncated } = flattenPlayableTracks(ordered);
        res.json({ tracks, truncated, limit: MAX_QUEUE_TRACKS });
        return;
      }

      const [listId, tagGroups] = await Promise.all([
        resolveListId(db, req, userId),
        resolveSavedFilterRefs(db, query, scope)
      ]);
      const base = withMaturity(
        buildContentsWhere(query, userId, isAdminRequest(req), tagGroups),
        scope
      );
      const where: Prisma.ContentWhereInput = { AND: [base, PLAYABLE_WHERE] };

      const sortParam = (query.sort as string) || '';
      const sortOrder = isListOrderSort(sortParam);
      const listOrder = listId !== null && sortOrder ? { listId, order: sortOrder.order } : null;

      // 画面の並びと再生順を必ず一致させる。リスト追加順だけは Content.orderBy で
      // 表現できないので、一覧と同じ逆向きクエリを通す
      const rows = listOrder
        ? (
            await fetchContentsInListOrder(db, {
              listId: listOrder.listId,
              where,
              order: listOrder.order,
              userId,
              scope,
              take: MAX_QUEUE_TRACKS
            })
          ).contents
        : await db.content.findMany({
            where,
            orderBy: parseSortParam(sortParam),
            // skip は渡さない（ページングではなく先頭から上限まで取る）
            take: MAX_QUEUE_TRACKS,
            select: SELECT
          });

      const { tracks, truncated } = flattenPlayableTracks(rows as PlayableRow[]);
      res.json({ tracks, truncated, limit: MAX_QUEUE_TRACKS });
    })
  );

  return router;
}
