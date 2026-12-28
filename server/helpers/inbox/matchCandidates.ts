import type { PrismaClient } from '../prismaClient';
import { collectedPayloadSchema } from './collectedSchema';
import { buildTitleStem } from '../titleCarryover/titleStem';
import {
  getTitleIndex,
  type TitleIndex,
  type TitleIndexRow
} from '../titleCarryover/titleIndexCache';
import { rankCandidates, type RankedRow } from '../titleCarryover/rankCandidates';
import { CANDIDATES_PER_ROW, type MatchCandidate } from './applyDtoTypes';
export type { MatchCandidate } from './applyDtoTypes';

/**
 * 鍵がまだ無い採録に、題名の似た作品の候補を出す。**何も書かない。**
 *
 * ## なぜ一括にしないのか
 * 鍵の一致（`applyPlan.ts` の対象）は「同じ商品だ」と機械的に言い切れるが、題名の類似は
 * 言い切れない。**別の作品に値が入っても画面のどこにも出ない**ので、ここは人が1件ずつ
 * 確定する（確定でやるのは鍵を入れることだけで、値の反映は一括側の1本に任せる）。
 *
 * 採録一覧の右パネルが1件選ぶたびに叩く単品版（`findCandidatesFor`）のみを提供する。
 * かつて存在した一覧版（`findMatchCandidates` / 一括反映の「要確認」段）は撤去済み
 * （鍵の無い採録は採録一覧から1件ずつ確定する運用に一本化した）。
 */

/**
 * 採録 1 件に対する候補。採録一覧の右パネルが1件選ぶたびに叩く。
 *
 * 採録が無ければ `null`（呼び出し側の 404 の材料）。既に同じ鍵を持つ作品があれば
 * 突き合わせるまでもなく `[]`（鍵は既に決まっており、確認の必要が無い）。
 */
export async function findCandidatesFor(
  db: PrismaClient,
  collectedId: number
): Promise<MatchCandidate[] | null> {
  const [row, { keyedContentIds, takenKeys }] = await Promise.all([
    db.collectedMetadata.findUnique({
      where: { id: collectedId },
      select: { platformId: true, externalId: true, payload: true }
    }),
    loadKeyedContents(db)
  ]);
  if (!row) return null;
  if (takenKeys.has(collectedKey(row.platformId, row.externalId))) return [];

  const stem = buildTitleStem(titleOf(row.payload));
  if (stem === '') return [];

  const index = await getTitleIndex(db);
  const { rankable, byId } = buildRankableIndex(index, keyedContentIds);
  return toMatchCandidates(rankCandidates(stem, rankable, CANDIDATES_PER_ROW), byId);
}

/**
 * 採録・作品共通の突き合わせ鍵。値へ絶対に現れない NUL 区切り（linkedContents.ts と同じ流儀）。
 * 作品側の platformId/externalId は列としては nullable だが、呼び出し元は
 * `where: { platformId: { not: null }, ... }` で絞った後の行しか渡さない
 */
function collectedKey(platformId: number | null, externalId: string | null): string {
  return `${platformId}\0${externalId}`;
}

/**
 * 鍵が入っている作品を読む。**候補からも外す** —— 既に別の商品と結ばれている作品を選ぶと
 * attach が 409 を返すだけで、人は理由が分からない
 */
async function loadKeyedContents(
  db: PrismaClient
): Promise<{ keyedContentIds: Set<number>; takenKeys: Set<string> }> {
  const keyed = await db.content.findMany({
    where: { deletedAt: null, platformId: { not: null }, externalId: { not: null } },
    select: { id: true, platformId: true, externalId: true }
  });
  return {
    keyedContentIds: new Set(keyed.map((c) => c.id)),
    takenKeys: new Set(keyed.map((c) => collectedKey(c.platformId, c.externalId)))
  };
}

/** 索引から鍵持ちを除いたランク対象と、id 引き（source lookup）用の Map */
function buildRankableIndex(
  index: TitleIndex,
  keyedContentIds: ReadonlySet<number>
): { rankable: TitleIndexRow[]; byId: Map<number, TitleIndexRow> } {
  return {
    rankable: index.rows.filter((row) => !keyedContentIds.has(row.id)),
    byId: new Map(index.rows.map((row) => [row.id, row]))
  };
}

/** ランク結果を DTO の形へ。候補の索引に無い id（理論上は無い）は捨てる */
function toMatchCandidates(
  ranked: readonly RankedRow[],
  byId: ReadonlyMap<number, TitleIndexRow>
): MatchCandidate[] {
  return ranked.flatMap((r) => {
    const source = byId.get(r.id);
    if (!source) return [];
    return [
      {
        contentId: r.id,
        title: source.title,
        thumbnailUrl: source.thumbnailPath ? `/api/media/${r.id}/thumbnail` : null,
        score: r.score
      }
    ];
  });
}

/** 保存済みの payload から題名だけ取る。読めない行は候補を出さない（空文字で落ちる） */
function titleOf(payload: string): string {
  const parsed = collectedPayloadSchema.safeParse(JSON.parse(payload));
  return parsed.success ? (parsed.data.title ?? '') : '';
}
