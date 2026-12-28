import { HttpError } from '../HttpError';
import type { PrismaClient, Prisma } from '../prismaClient';
import { normalizeSourceRole } from './normalizeSourceRole';

/** 覚えたい対応 1 件。`POST /role-aliases/remember` の items[] と同じ形 */
export type RoleAliasItem = {
  platformId: number;
  sourceRole: string;
  creatorTypeId: string;
};

export type RememberOutcome = 'created' | 'updated' | 'unchanged';

/** sourceRole は正規化後の値（保存した姿）で返す */
export type RememberRoleAliasResult = RoleAliasItem & { outcome: RememberOutcome };

/** 同鍵 (platformId, sourceRole) の畳み込みと既存行の突合に使う。NUL 区切りは purchases.ts の batchKey と同じ */
const keyOf = (platformId: number, sourceRole: string) => `${platformId}\0${sourceRole}`;

type Entry = { index: number; item: RoleAliasItem };

/**
 * sourceRole を正規化し、同鍵は**後勝ち**で 1 件に畳む（値は最後のもの、位置は最初に現れた所）。
 * `index` は勝った item の元の位置で、400 の extra で「どの item か」を指すのに使う。
 * 配列入力の trim + NFC + 畳み込みは `tags/crud.ts` の normalizeAliasList と同じ形。
 */
function foldItems(items: readonly RoleAliasItem[]): Entry[] {
  const folded = new Map<string, Entry>();
  items.forEach((raw, index) => {
    const item: RoleAliasItem = { ...raw, sourceRole: normalizeSourceRole(raw.sourceRole) };
    const key = keyOf(item.platformId, item.sourceRole);
    const prev = folded.get(key);
    if (prev) {
      prev.item = item;
      prev.index = index;
    } else {
      folded.set(key, { index, item });
    }
  });
  return [...folded.values()];
}

/**
 * platform / creatorType の存在を**全件まとめて**検証する（item ごとに findUnique するとループ内クエリになる）。
 * 未登録は作らず 400（`resolvePlatformId` と同じ姿勢 — 外部プロセス由来の id でマスタを増やさない）。
 * FK の P2003 は tx 内の背止めで、通常はここで先に止まる。
 */
async function assertReferencesExist(tx: Prisma.TransactionClient, entries: Entry[]) {
  const platformIds = [...new Set(entries.map((e) => e.item.platformId))];
  const creatorTypeIds = [...new Set(entries.map((e) => e.item.creatorTypeId))];
  const [platforms, creatorTypes] = await Promise.all([
    tx.platform.findMany({ where: { id: { in: platformIds } }, select: { id: true } }),
    tx.creatorType.findMany({ where: { id: { in: creatorTypeIds } }, select: { id: true } })
  ]);
  const knownPlatforms = new Set(platforms.map((p) => p.id));
  const knownTypes = new Set(creatorTypes.map((t) => t.id));
  for (const { index, item } of entries) {
    if (!knownPlatforms.has(item.platformId)) {
      throw new HttpError(400, `未登録のプラットフォームです: ${item.platformId}`, {
        field: 'platformId',
        index,
        item
      });
    }
    if (!knownTypes.has(item.creatorTypeId)) {
      throw new HttpError(400, `未登録の役割です: ${item.creatorTypeId}`, {
        field: 'creatorTypeId',
        index,
        item
      });
    }
  }
}

/**
 * 取り込みダイアログで人が選んだ「表記 → 役割」の対応をまとめて覚える（一括 upsert）。
 *
 * 結果は畳んだ後の items と同じ順で、1 件ごとに `created` / `updated` / `unchanged` を返す
 * （画面が「新しく覚えた N 件 / 変えた M 件」を数えるため）。
 *
 * **全件検証してから、全件を 1 つの $transaction で書く。** 未登録の platformId / creatorTypeId が
 * 1 件でもあれば 400 で**1 行も書かない**（半端に残すと、どこまで覚えたか画面から分からない）。
 * 既存行の突合は `platformId in × sourceRole in` の superset を 1 回引いて Map で完全一致だけ拾う
 * （鍵ごとの findUnique を item 数だけ撃たない。OR 連鎖も作らない）。
 *
 * 件数上限（100）は呼び出し側の zod が持つ。ここは渡された分を全部処理する。
 */
export async function rememberRoleAliases(
  db: PrismaClient,
  items: readonly RoleAliasItem[]
): Promise<RememberRoleAliasResult[]> {
  const entries = foldItems(items);
  if (entries.length === 0) return [];

  return db.$transaction(async (tx) => {
    await assertReferencesExist(tx, entries);

    const existing = await tx.creatorRoleAlias.findMany({
      where: {
        platformId: { in: [...new Set(entries.map((e) => e.item.platformId))] },
        sourceRole: { in: [...new Set(entries.map((e) => e.item.sourceRole))] }
      },
      select: { id: true, platformId: true, sourceRole: true, creatorTypeId: true }
    });
    const byKey = new Map(existing.map((r) => [keyOf(r.platformId, r.sourceRole), r]));

    const results: RememberRoleAliasResult[] = [];
    for (const { item } of entries) {
      const found = byKey.get(keyOf(item.platformId, item.sourceRole));
      if (!found) {
        await tx.creatorRoleAlias.create({ data: item });
        results.push({ ...item, outcome: 'created' });
      } else if (found.creatorTypeId !== item.creatorTypeId) {
        await tx.creatorRoleAlias.update({
          where: { id: found.id },
          data: { creatorTypeId: item.creatorTypeId }
        });
        results.push({ ...item, outcome: 'updated' });
      } else {
        results.push({ ...item, outcome: 'unchanged' });
      }
    }
    return results;
  });
}
