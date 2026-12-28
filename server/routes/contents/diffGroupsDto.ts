import { comparePageOrder } from '../../helpers/diffGroups/pageOrder';
import { pageMapKey } from '../../helpers/pageMap';
import type { DiffGroupMemberRow } from '../../helpers/diffGroups/persistDiffGroups';
import type { DiffGroupPageRef, DiffGroupsResponse, DiffGroupsStatus } from './diffGroupsSchema';

/**
 * GET レスポンス組み立て用の家族メンバー。
 * `pageMap` が null = ページを解決できないメンバー（非画像種別 / path 無し）。
 * このメンバーの行は全て落ちる。
 */
export interface DtoMember {
  contentId: number;
  /** 0 = 本体、1.. = 子バリアント（id 昇順）。表示順（comparePageOrder）に使う */
  memberIndex: number;
  pageMap: Map<string, number> | null;
}

export interface BuildDiffGroupsResponseInput {
  rootContentId: number;
  status: DiffGroupsStatus;
  version: number | null;
  computedAt: Date | null;
  edited: boolean;
  /** 閲覧者に見える家族メンバーだけを渡す（見えないメンバーは呼び出し側で除く） */
  members: readonly DtoMember[];
  rows: readonly DiffGroupMemberRow[];
}

/** ページ順（comparePageOrder）を計算するために、DiffGroupPageRef へ並び替え用の情報を添えたもの */
interface ResolvedPage extends DiffGroupPageRef {
  memberIndex: number;
  fileIndex: number;
  entryIndex: number | null;
}

/**
 * 保存行（DB 非依存の純粋関数）を GET レスポンスへ組み立てる。
 *
 * - 行のメンバーが `members` に無い（見えない/削除済み/借り手）、または `pageMap` が
 *   null、あるいは `pageMap` にそのキーが無い（ページ解決に失敗した）行は落とす。
 * - 落として 2 ページ未満になったグループは返さない（「グループは 2 ページ以上」の
 *   不変を保つ）。
 * - **groupNo は保存値のまま返す（再採番しない）。** groupNo は手動修正 API（PUT）が
 *   グループを名指しする識別子であり、GET のたびに詰め直すと「見せている一覧の番号」と
 *   「実際に保存されている番号」がずれ、閲覧者ごとに見え方が違う状況で PUT が
 *   別グループへ誤って当たる事故になる。欠番は許容する。
 */
export function buildDiffGroupsResponse(input: BuildDiffGroupsResponseInput): DiffGroupsResponse {
  const memberByContentId = new Map<number, DtoMember>();
  for (const m of input.members) memberByContentId.set(m.contentId, m);

  const byGroupNo = new Map<number, ResolvedPage[]>();
  for (const row of input.rows) {
    const member = memberByContentId.get(row.contentId);
    if (!member || !member.pageMap) continue;
    const page = member.pageMap.get(pageMapKey(row.fileIndex, row.entryIndex));
    if (page === undefined) continue;

    const resolved: ResolvedPage = {
      contentId: row.contentId,
      page,
      memberIndex: member.memberIndex,
      fileIndex: row.fileIndex,
      entryIndex: row.entryIndex
    };
    const bucket = byGroupNo.get(row.groupNo);
    if (bucket) bucket.push(resolved);
    else byGroupNo.set(row.groupNo, [resolved]);
  }

  const groups: DiffGroupsResponse['groups'] = [];
  const groupNos = [...byGroupNo.keys()].sort((a, b) => a - b);
  for (const groupNo of groupNos) {
    const pages = byGroupNo.get(groupNo) as ResolvedPage[];
    if (pages.length < 2) continue;
    const sorted = [...pages].sort(comparePageOrder);
    groups.push({
      groupNo,
      pages: sorted.map(({ contentId, page }) => ({ contentId, page }))
    });
  }

  return {
    rootContentId: input.rootContentId,
    status: input.status,
    version: input.version,
    computedAt: input.computedAt ? input.computedAt.toISOString() : null,
    edited: input.edited,
    memberContentIds: input.members.map((m) => m.contentId),
    groups
  };
}
