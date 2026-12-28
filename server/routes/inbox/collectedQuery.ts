import type { Prisma, PrismaClient } from '../../helpers/prismaClient';
import { HttpError } from '../../helpers/HttpError';
import { findLinkedCollectedIds } from '../../helpers/inbox/linkedContents';
import type { CollectedCounts } from '../../helpers/inbox/collectedDtoTypes';
import { EMPTY_MISSING, parseCollectedId } from './collectedDto';

/**
 * 採録一覧（`GET /inbox/collected`）の where / sort / counts の組み立て。
 *
 * `collected.ts` から切り出してあるのは、一覧本体と「4択バッジの内訳」（counts）が
 * **同じ絞り込み条件の一部を共有する**ため。母集団（platform + q）を作る関数を1つに
 * まとめておかないと、どちらか片方だけ直して両者がずれる事故が起きる
 * （counts だけ platform を見落とす、のような）。
 */

// ============================================
// where
// ============================================

/**
 * 母集団の絞り込み（`platform` / `platformId` / `externalId` / `q`）。
 *
 * **`linked` と `broken` はここに含めない。** counts はこの母集団に対して
 * 「絞り込みを無視した」内訳を数える口なので、その2つを混ぜると母集団自体が
 * 絞り込みの影響を受けてしまう（buildCollectedWhere と computeCollectedCounts の
 * 両方がここを通ることで、母集団の定義が1箇所に閉じる）。
 *
 * `platform` / `platformId` は未登録の名前・非数値でも 400 にしない（空配列に倒す）。
 * 絞り込みは検索であって投函ではないため（purchases.ts の buildPurchaseWhere と同じ判断）。
 */
function buildCollectedPopulationCore(
  query: Record<string, unknown>
): Prisma.CollectedMetadataWhereInput {
  const where: Prisma.CollectedMetadataWhereInput = {};
  const platform = query.platform;
  if (typeof platform === 'string' && platform !== '') {
    // 保存側が NFC で持つので検索側も揃える（entityResolver.ts と同じ理由）
    where.platform = { name: platform.normalize('NFC') };
  }

  const rawPlatformId = query.platformId;
  if (typeof rawPlatformId === 'string' && rawPlatformId !== '') {
    // 数字列 → 整数の規則はパスの `:id` と同じなので共用する
    const platformId = parseCollectedId(rawPlatformId);
    // 空集合の in は「どの行にも一致しない」。-1 のような番兵を置くより意図が読める
    if (platformId === null) where.id = { in: [] };
    else where.platformId = platformId;
  }
  const externalId = query.externalId;
  if (typeof externalId === 'string' && externalId !== '') {
    // 保存側（saveCollected）が NFC で持つので検索側も揃える
    where.externalId = externalId.normalize('NFC');
  }

  const q = parseCollectedQuery(query.q);
  if (q !== null) {
    // title・externalId のどちらかに部分一致すれば拾う。payload 全体（JSON 文字列）へ
    // LIKE を当てないのは、説明文やタグにまで当たって結果が説明できなくなるため
    where.OR = [{ title: { contains: q } }, { externalId: { contains: q } }];
  }
  return where;
}

/** `?q=`。NFC へ揃えて trim し、空なら「指定なし」として扱う */
function parseCollectedQuery(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.normalize('NFC').trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * 一覧本体の where。母集団に加えて `broken=true`（missing 非空）を重ねる。
 * `linked` はここでは扱わない —— 同じ鍵の作品を引く必要があり非同期になるため、
 * 呼び出し側（collected.ts）が `applyLinkedFilter` で重ねる。
 */
export function buildCollectedWhere(
  query: Record<string, unknown>
): Prisma.CollectedMetadataWhereInput {
  const where = buildCollectedPopulationCore(query);
  if (query.broken === 'true') where.missing = { not: EMPTY_MISSING };
  return where;
}

/** counts 用の母集団 where。`linked` / `broken` の絞り込みを含まない */
export function buildCollectedPopulationWhere(
  query: Record<string, unknown>
): Prisma.CollectedMetadataWhereInput {
  return buildCollectedPopulationCore(query);
}

/**
 * `linked=true|false`。同じ鍵 `(platformId, externalId)` を持つ作品の有無で絞る。
 * それ以外の値は無指定と同じ。
 *
 * 採録と作品に relation は無いので where の relation filter では書けない。JOIN で id 集合を
 * 取って `in / notIn` に畳む（`linkedContents.ts` の JSDoc）。**指定が無ければ問い合わせない。**
 * 既存の where と `AND` で重ねるのは、母集団の where が置く `id: { in: [] }` を潰さないため。
 */
export async function applyLinkedFilter(
  db: PrismaClient,
  where: Prisma.CollectedMetadataWhereInput,
  linked: unknown
): Promise<Prisma.CollectedMetadataWhereInput> {
  if (linked !== 'true' && linked !== 'false') return where;
  const ids = await findLinkedCollectedIds(db);
  return { AND: [where, { id: linked === 'true' ? { in: ids } : { notIn: ids } }] };
}

// ============================================
// sort
// ============================================

/** 一覧の並び順。`collected_*` は届いた順（receivedAt）、`title_asc` は題名の辞書順 */
export const COLLECTED_SORTS = ['collected_desc', 'collected_asc', 'title_asc'] as const;

export type CollectedSort = (typeof COLLECTED_SORTS)[number];

/** `?sort=`。省略は既定（collected_desc）、それ以外の値は 400 */
export function parseCollectedSort(raw: unknown): CollectedSort {
  if (raw === undefined || raw === '') return 'collected_desc';
  if (typeof raw === 'string' && (COLLECTED_SORTS as readonly string[]).includes(raw)) {
    return raw as CollectedSort;
  }
  throw new HttpError(400, `sort は ${COLLECTED_SORTS.join(' | ')} のいずれかです`);
}

/**
 * `sort` を Prisma の orderBy へ。同値の決着に必ず `id` を添える
 * （receivedAt の同着・title の重複で並びが実行ごとに揺れないように）。
 *
 * `title_asc` は `nulls: 'last'` で壊れた採録（title 無し）を末尾に送る。
 */
export function collectedOrderBy(
  sort: CollectedSort
): Prisma.CollectedMetadataOrderByWithRelationInput[] {
  switch (sort) {
    case 'collected_asc':
      return [{ receivedAt: 'asc' }, { id: 'asc' }];
    case 'title_asc':
      return [{ title: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }];
    case 'collected_desc':
      return [{ receivedAt: 'desc' }, { id: 'desc' }];
  }
}

// ============================================
// counts
// ============================================

/**
 * 状態 4 択バッジの内訳。**`populationWhere` に対して数える**（呼び出し側が
 * `linked` / `broken` を含めない where を渡す前提。含めてしまうと「今の絞り込みの中の
 * 内訳」ではなく「絞り込んだ後の内訳」になり、他のバッジの数字が動かなくなる）。
 *
 * `unlinked + linked === all`。`broken` は missing の有無という別軸なので合計には含めない。
 */
export async function computeCollectedCounts(
  db: PrismaClient,
  populationWhere: Prisma.CollectedMetadataWhereInput
): Promise<CollectedCounts> {
  // linkedIds の取得と all / broken の集計は互いに依存しない
  const [linkedIds, all, broken] = await Promise.all([
    findLinkedCollectedIds(db),
    db.collectedMetadata.count({ where: populationWhere }),
    db.collectedMetadata.count({
      where: { AND: [populationWhere, { missing: { not: EMPTY_MISSING } }] }
    })
  ]);
  // linked は linkedIds が要るので上の3つより後段になる
  const linked = await db.collectedMetadata.count({
    where: { AND: [populationWhere, { id: { in: linkedIds } }] }
  });
  return { all, unlinked: all - linked, linked, broken };
}
