import type { PrismaClient } from '../../helpers/prismaClient';
import { parseIds } from '../../helpers/filterBuilder';
import { expandTagIds } from '../../helpers/tagRedirect';
import { expandPlatformIds } from '../../helpers/platformRedirect';
import { canSeeAdultTags } from '../../helpers/tagScope';
import type { AccessScope } from '../../helpers/contentScope';
import { requireUserId } from '../../helpers/requestUser';
import { parseListIdParam, requireReadableList } from '../../helpers/contentListAccess';

/**
 * 作品一覧の where を組む前の「非同期な下ごしらえ」。
 *
 * 一覧（GET /contents）・件数（/contents/count）・再生キューへの展開（/contents/play-queue）が
 * **同じ3段**（下ごしらえ → buildContentsWhere → withMaturity）を通る必要があるため、
 * ルータのクロージャから出して共有する。片方だけ手当てすると
 * 「一覧には出ないのにキューには出る」のような食い違いが生まれる。
 */

/**
 * list クエリを検証する。閲覧できないリスト（他ユーザーの非共有）は 404 で伏せる。
 * ここを通した後は buildListFilter が userId を見ずに絞り込んでよい
 * （共有リストでは owner が入れた項目を見せる必要があるため）。
 */
export async function resolveListId(
  db: PrismaClient,
  req: Parameters<typeof requireUserId>[0],
  userId: string
): Promise<number | null> {
  const listId = parseListIdParam(req.query.list);
  if (listId !== null) await requireReadableList(db, listId, userId);
  return listId;
}

/**
 * 保存済み条件に残った「統合・分割で消えたタグ / プラットフォームの ID」を引き継ぎ先へ展開する。
 *
 * カスタムビュー / ダッシュボードのウィジェットは専用 API を持たず `GET /api/contents`
 * を再利用するため、この 2 経路を通せば全ての絞り込みに効く。
 * platformIds は pid の指定が無ければ undefined（buildContentsWhere が query を使う）。
 */
export async function resolveSavedFilterRefs(
  db: PrismaClient,
  query: Record<string, unknown>,
  // 必須: 付け忘れると R18 タグでの絞り込みが見えない人にも効いてしまうため、型で止める
  scope: AccessScope
): Promise<{
  tagGroups: number[][];
  notagGroups: number[][];
  platformIds?: number[];
  /** 成人向けタグを見られない人。buildContentsWhere が見えないタグでの絞り込みを無効にする */
  hideAdultTags: boolean;
}> {
  const pids = parseIds(query.pid);
  const [tagGroups, notagGroups, platformIds] = await Promise.all([
    expandTagIds(db, parseIds(query.tag)),
    expandTagIds(db, parseIds(query.notag)),
    pids.length ? expandPlatformIds(db, pids) : undefined
  ]);
  return {
    tagGroups,
    notagGroups,
    hideAdultTags: !canSeeAdultTags(scope),
    ...(platformIds && { platformIds })
  };
}
