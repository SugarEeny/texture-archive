import type { PrismaClient } from '../prismaClient';
import { isViewableContentType } from '../viewerPaging';
import { DIFF_GROUP_VERSION } from './diffGroupConstants';

/**
 * 差分グループの一括走査の母集団を決める。
 *
 * 単位は「家族」= 本体（`parentContentId` が null）+ 子バリアント。状態列
 * （`diffGroupVersion` / `diffGroupedAt` / `diffGroupsEditedAt`）は本体だけが持つ
 * （`resolveFamily.ts` の家族の考え方と同じ）。
 */

export interface DiffGroupScanCandidate {
  rootId: number;
  title: string;
  /** 本体の diffGroupsEditedAt != null（人が手直し済み） */
  edited: boolean;
  /** 家族のメンバー数（借り手を除く。本体 + 借り手でない子） */
  memberCount: number;
}

export interface DiffGroupScanCounts {
  pending: number;
  edited: number;
  total: number;
}

interface FamilyMemberLike {
  contentTypeId: string;
  path: string | null;
  fileSourceContentId: number | null;
  updatedAt: Date;
}

/** 走査の母集団に入りうるメンバー = 画像系で実体を持ち、実体を借りていない */
function isEligibleMember(m: FamilyMemberLike): boolean {
  return (
    isViewableContentType(m.contentTypeId) && m.path !== null && m.fileSourceContentId === null
  );
}

const ROOT_SELECT = {
  id: true,
  title: true,
  contentTypeId: true,
  path: true,
  fileSourceContentId: true,
  updatedAt: true,
  diffGroupVersion: true,
  diffGroupedAt: true,
  diffGroupsEditedAt: true
} as const;

const CHILD_SELECT = {
  id: true,
  parentContentId: true,
  contentTypeId: true,
  path: true,
  fileSourceContentId: true,
  updatedAt: true
} as const;

/**
 * 走査が要る家族の候補を DB から読む。1 家族 1 件。
 *
 * クエリは 2 本（本体・子）で、`id: { in [...] }` では絞らない。母集団が数万件に
 * なると SQLite の変数上限に当たるため（`loadScanInputs.ts` と同じ理由）。
 *
 * 母集団の入口は「家族のいずれかのメンバーが画像系（`isViewableContentType`）で
 * `path` を持ち、実体の借り手でない」こと。本体だけで足切りしない — 本体が動画で
 * 子だけが CG集 という家族もありうる。
 *
 * 走査が要る条件は次のいずれか:
 * - 本体の `diffGroupVersion` が null、または `DIFF_GROUP_VERSION` 未満（版が古い）
 * - `diffGroupedAt` より新しい `updatedAt` を持つ**子**がいる
 *   （子だけが差し替わった / 増えた家族を拾う唯一の手段。メタ情報の編集だけでも
 *   `updatedAt` は動くので再走査が余分に増えうるが、母集団に入らない家族は
 *   そもそもデコードしないので安い）。**本体の `updatedAt` は見ない** — 保存
 *   （`persistDiffGroups`）自体が本体の行を更新して `updatedAt` を `diffGroupedAt` の
 *   数 ms 後ろへ動かすため、見ると計算した端から全家族が「要走査」に戻る（実機で発覚）。
 *   本体のファイル差し替えは finalize が家族ごと計算し直すので、ここで拾う必要は無い
 */
export async function loadDiffGroupScanCandidates(
  db: PrismaClient
): Promise<DiffGroupScanCandidate[]> {
  const [roots, children] = await Promise.all([
    db.content.findMany({
      where: { parentContentId: null, deletedAt: null },
      select: ROOT_SELECT,
      orderBy: { id: 'asc' }
    }),
    db.content.findMany({
      where: { parentContentId: { not: null }, deletedAt: null },
      select: CHILD_SELECT
    })
  ]);

  const childrenByRoot = new Map<number, (typeof children)[number][]>();
  for (const c of children) {
    if (c.parentContentId === null) continue; // where で除外済み。型を絞るためのガード
    const list = childrenByRoot.get(c.parentContentId) ?? [];
    list.push(c);
    childrenByRoot.set(c.parentContentId, list);
  }

  const candidates: DiffGroupScanCandidate[] = [];
  for (const root of roots) {
    const kids = childrenByRoot.get(root.id) ?? [];
    const members: FamilyMemberLike[] = [root, ...kids];

    if (!members.some(isEligibleMember)) continue;

    const versionStale =
      root.diffGroupVersion === null || root.diffGroupVersion < DIFF_GROUP_VERSION;
    const groupedAt = root.diffGroupedAt;
    const childNewer =
      groupedAt !== null && kids.some((k) => k.updatedAt.getTime() > groupedAt.getTime());
    if (!versionStale && !childNewer) continue;

    const memberCount = 1 + kids.filter((k) => k.fileSourceContentId === null).length;
    candidates.push({
      rootId: root.id,
      title: root.title,
      edited: root.diffGroupsEditedAt !== null,
      memberCount
    });
  }

  return candidates;
}

/** 候補から実際に走査する対象を選ぶ。順序は入力（id 昇順）のまま */
export function selectDiffGroupScanTargets(
  candidates: readonly DiffGroupScanCandidate[],
  opts: { includeEdited: boolean; limit?: number }
): DiffGroupScanCandidate[] {
  const filtered = opts.includeEdited ? candidates : candidates.filter((c) => !c.edited);
  return opts.limit === undefined ? [...filtered] : filtered.slice(0, opts.limit);
}

/** 候補件数の内訳。画面の「未走査 N 件」に出す */
export function countDiffGroupScan(
  candidates: readonly DiffGroupScanCandidate[]
): DiffGroupScanCounts {
  let edited = 0;
  for (const c of candidates) if (c.edited) edited++;
  return { pending: candidates.length - edited, edited, total: candidates.length };
}
