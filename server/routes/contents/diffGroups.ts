import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { requireScope } from '../../middleware/accessScope';
import { isContentVisible, type AccessScope } from '../../helpers/contentScope';
import {
  resolveFamily,
  type DiffFamily,
  type FamilyMember
} from '../../helpers/diffGroups/resolveFamily';
import { readDiffGroupRows, persistDiffGroups } from '../../helpers/diffGroups/persistDiffGroups';
import { applyDiffGroupEdit } from '../../helpers/diffGroups/applyDiffGroupEdit';
import { computeAndPersistDiffGroups } from '../../helpers/diffGroups/computeDiffGroups';
import type { DiffGroup, DiffGroupPage } from '../../helpers/diffGroups/types';
import { buildPageMap } from '../../helpers/pageMap';
import {
  isViewableContentType,
  computeTotalPages,
  resolvePageLocation
} from '../../helpers/viewerPaging';
import { buildDiffGroupsResponse, type DtoMember } from './diffGroupsDto';
import {
  diffGroupEditSchema,
  diffGroupRecomputeSchema,
  type DiffGroupsResponse,
  type DiffGroupsStatus
} from './diffGroupsSchema';

const ROOT_STATE_SELECT = {
  id: true,
  diffGroupVersion: true,
  diffGroupedAt: true,
  diffGroupsEditedAt: true
} as const;

/** 家族メンバー 1 件ぶんの ContentFile 行 */
type FileRow = {
  contentId: number;
  fileIndex: number;
  fileName: string | null;
  length: number | null;
};

/** contentId → その content の ContentFile 一覧、をまとめて 1 クエリで引く */
async function loadFilesByContentId(
  db: PrismaClient,
  contentIds: readonly number[]
): Promise<Map<number, FileRow[]>> {
  const files = await db.contentFile.findMany({
    where: { contentId: { in: contentIds as number[] } },
    select: { contentId: true, fileIndex: true, fileName: true, length: true }
  });
  const byContentId = new Map<number, FileRow[]>();
  for (const f of files) {
    const bucket = byContentId.get(f.contentId);
    if (bucket) bucket.push(f);
    else byContentId.set(f.contentId, [f]);
  }
  return byContentId;
}

/** ページを解決できるメンバーだけ pageMap を組み立てる。それ以外（非画像種別・path 無し）は null */
function buildMember(member: FamilyMember, files: FileRow[], dataDir: string): DtoMember {
  if (!isViewableContentType(member.contentTypeId) || !member.path) {
    return { contentId: member.contentId, memberIndex: member.memberIndex, pageMap: null };
  }
  const contentLike = {
    contentTypeId: member.contentTypeId,
    path: member.path,
    contentFiles: files
  };
  const totalPages = computeTotalPages(contentLike);
  return {
    contentId: member.contentId,
    memberIndex: member.memberIndex,
    pageMap: buildPageMap(contentLike, totalPages, dataDir)
  };
}

/**
 * GET が返す形を組み立てる共通経路。PUT / POST recompute も書き込み後に
 * この同じ経路で応答を作り直す（「保存直後の GET と同じ形」を保証する）。
 *
 * ページ番号は保存せず `(contentId, fileIndex, entryIndex)` だけを持つため、表示の
 * たびに content ごとに解決する（`server/helpers/pageMap.ts` 参照。ページ属性・注釈と
 * 同じ規則）。
 *
 * 子の論理削除は member 行が残ったままになる（`ContentDiffGroupMember` モデルコメント
 * 参照）が、`resolveFamily` が `deletedAt: null` で家族を絞っているため、削除済みの
 * 子はここへ来る前に落ちている。
 *
 * `:id` が視聴制限対象の子でも 404 にはしない。`createContentAccessGuard` は `:id`
 * 自身のレーティングだけを見る単品ガードで、家族の他メンバーの可視性は別の話
 * （`detail.ts` の relatedSeries / variantGroup と同じ規律）。ここでは見えるメンバー
 * だけを `isContentVisible` でメモリ上フィルタし、見えないメンバーのページは
 * `buildDiffGroupsResponse` 側で行ごと落とす。
 */
async function loadDiffGroupsResponse(
  db: PrismaClient,
  dataDir: string,
  scope: AccessScope,
  id: number
): Promise<DiffGroupsResponse> {
  const family = await resolveFamily(db, id);
  if (!family) throw new HttpError(404, 'Content not found');

  const root = await db.content.findUnique({
    where: { id: family.rootId },
    select: ROOT_STATE_SELECT
  });
  if (!root) throw new HttpError(404, 'Content not found');

  const visibleMembers = family.members.filter((m) => isContentVisible(scope, m.maturityRatingId));
  const status: DiffGroupsStatus = root.diffGroupVersion == null ? 'none' : 'computed';

  if (status === 'none') {
    return buildDiffGroupsResponse({
      rootContentId: family.rootId,
      status,
      version: null,
      computedAt: null,
      edited: root.diffGroupsEditedAt != null,
      members: visibleMembers.map((m) => ({
        contentId: m.contentId,
        memberIndex: m.memberIndex,
        pageMap: null
      })),
      rows: []
    });
  }

  // 家族ぶんの ContentFile と保存行は互いに独立なので並列取得する
  const [filesByContentId, rows] = await Promise.all([
    loadFilesByContentId(
      db,
      visibleMembers.map((m) => m.contentId)
    ),
    readDiffGroupRows(db, family.rootId)
  ]);
  const members = visibleMembers.map((m) =>
    buildMember(m, filesByContentId.get(m.contentId) ?? [], dataDir)
  );

  return buildDiffGroupsResponse({
    rootContentId: family.rootId,
    status,
    version: root.diffGroupVersion,
    computedAt: root.diffGroupedAt,
    edited: root.diffGroupsEditedAt != null,
    members,
    rows
  });
}

/**
 * `{contentId, page}` の入力参照を、家族の中で `DiffGroupPage`（fileIndex/entryIndex/
 * memberIndex）へ解決する。家族に属さない contentId、ページ非対応・範囲外のページは
 * すべて 400（呼び出し側の取り違えを黙って通さない）。
 *
 * `filePath` には解決した fileIndex の `ContentFile.fileName`（コンテナ識別。例:
 * `1.cbz`）を入れ、`fileName`（cbz 内エントリ名）は null にする。これらは現状
 * 読む側が使っていない、将来のアンカー追従用の予備列（`persistDiffGroups.ts` 参照）。
 */
async function resolveEditTargets(
  db: PrismaClient,
  dataDir: string,
  family: DiffFamily,
  refs: readonly { contentId: number; page: number }[]
): Promise<DiffGroupPage[]> {
  const memberByContentId = new Map(family.members.map((m) => [m.contentId, m]));
  const filesByContentId = await loadFilesByContentId(
    db,
    family.members.map((m) => m.contentId)
  );

  return refs.map((ref) => {
    const member = memberByContentId.get(ref.contentId);
    if (!member) throw new HttpError(400, `content ${ref.contentId} は家族に属していません`);
    const memberFiles = filesByContentId.get(ref.contentId) ?? [];
    if (!isViewableContentType(member.contentTypeId) || !member.path) {
      throw new HttpError(400, `content ${ref.contentId} はページに対応していません`);
    }
    const contentLike = {
      contentTypeId: member.contentTypeId,
      path: member.path,
      contentFiles: memberFiles
    };
    let loc;
    try {
      loc = resolvePageLocation(contentLike, ref.page, dataDir);
    } catch {
      throw new HttpError(400, `content ${ref.contentId} の page ${ref.page} は範囲外です`);
    }
    const filePath = memberFiles.find((f) => f.fileIndex === loc.fileIndex)?.fileName ?? null;
    return {
      contentId: ref.contentId,
      fileIndex: loc.fileIndex,
      entryIndex: loc.entryIndex,
      memberIndex: member.memberIndex,
      filePath,
      fileName: null
    };
  });
}

/** 保存行を `applyDiffGroupEdit` の入力形へ。家族に居ないメンバーの行（削除済み・借り手）は落とす */
function rowsToGroups(
  rows: readonly {
    contentId: number;
    groupNo: number;
    fileIndex: number;
    entryIndex: number | null;
    filePath: string | null;
    fileName: string | null;
  }[],
  family: DiffFamily
): DiffGroup[] {
  const memberIndexByContentId = new Map(family.members.map((m) => [m.contentId, m.memberIndex]));
  const byGroupNo = new Map<number, DiffGroupPage[]>();
  for (const row of rows) {
    const memberIndex = memberIndexByContentId.get(row.contentId);
    if (memberIndex === undefined) continue;
    const page: DiffGroupPage = {
      contentId: row.contentId,
      fileIndex: row.fileIndex,
      entryIndex: row.entryIndex,
      memberIndex,
      filePath: row.filePath,
      fileName: row.fileName
    };
    const bucket = byGroupNo.get(row.groupNo);
    if (bucket) bucket.push(page);
    else byGroupNo.set(row.groupNo, [page]);
  }
  return [...byGroupNo.entries()].map(([groupNo, pages]) => ({ groupNo, pages }));
}

export function createContentsDiffGroupsRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/contents/:id/diff-groups',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');
      const scope = requireScope(req);
      res.json(await loadDiffGroupsResponse(db, dataDir, scope, id));
    })
  );

  router.put(
    '/contents/:id/diff-groups',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');

      const parsed = diffGroupEditSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.issues[0]?.message ?? '入力内容に不備があります');
      }

      const family = await resolveFamily(db, id);
      if (!family) throw new HttpError(404, 'Content not found');

      const root = await db.content.findUnique({
        where: { id: family.rootId },
        select: ROOT_STATE_SELECT
      });
      if (!root) throw new HttpError(404, 'Content not found');
      if (root.diffGroupVersion == null) {
        throw new HttpError(409, '先に差分グループを計算してください');
      }

      // 対象ページの解決と現在の保存行の取得は互いに独立
      const [targets, currentRows] = await Promise.all([
        resolveEditTargets(db, dataDir, family, parsed.data.pages),
        readDiffGroupRows(db, family.rootId)
      ]);
      const currentGroups = rowsToGroups(currentRows, family);
      const updated = applyDiffGroupEdit(currentGroups, { op: parsed.data.op, pages: targets });
      await persistDiffGroups(db, family.rootId, updated, 'edited');

      const scope = requireScope(req);
      res.json(await loadDiffGroupsResponse(db, dataDir, scope, id));
    })
  );

  /**
   * POST /contents/:id/diff-groups/recompute
   *
   * 子 id で叩いても家族全体（本体 + バリアント）が走る。UI の文言は
   * 「この作品とバリアントを調べ直す」のように家族単位であることを示すこと。
   *
   * 同期で返す: 作品単位の計算は候補ペアが無ければデコード無しで数秒未満に収まり
   * （`diffGroupConstants.ts` の実測値参照）、上限は `DIFF_MAX_PAGES` /
   * `DIFF_MAX_CANDIDATE_PAIRS` が切って `truncated` を立てるため、無制限に
   * 長時間化する経路ではない。
   */
  router.post(
    '/contents/:id/diff-groups/recompute',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');

      const parsed = diffGroupRecomputeSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.issues[0]?.message ?? '入力内容に不備があります');
      }

      const family = await resolveFamily(db, id);
      if (!family) throw new HttpError(404, 'Content not found');

      const root = await db.content.findUnique({
        where: { id: family.rootId },
        select: { diffGroupsEditedAt: true }
      });
      if (!root) throw new HttpError(404, 'Content not found');
      if (root.diffGroupsEditedAt != null && parsed.data.discardEdits !== true) {
        throw new HttpError(
          409,
          '手動修正があります。破棄して計算し直すには discardEdits を指定してください'
        );
      }

      const result = await computeAndPersistDiffGroups(db, dataDir, id);
      if (!result) throw new HttpError(404, 'Content not found');

      const scope = requireScope(req);
      const base = await loadDiffGroupsResponse(db, dataDir, scope, id);
      res.json({
        ...base,
        truncated: result.truncated,
        pageCount: result.pageCount,
        candidatePairs: result.candidatePairs,
        decodedPages: result.decodedPages
      });
    })
  );

  return router;
}
