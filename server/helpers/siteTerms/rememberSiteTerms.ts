import { HttpError } from '../HttpError';
import type { PrismaClient, Prisma } from '../prismaClient';
import { normalizeSourceTerm } from './normalizeSourceTerm';
import { TARGET_MASTER, type SiteTermKind } from './siteTermKind';

/** 覚えたい対応 1 件。`POST /term-aliases/remember` の items[] と同じ形 */
export type SiteTermAliasItem = {
  platformId: number;
  kind: SiteTermKind;
  sourceTerm: string;
  targetId: string;
};

export type RememberOutcome = 'created' | 'updated' | 'unchanged';

/** sourceTerm は正規化後の値（保存した姿）で返す */
export type RememberSiteTermResult = SiteTermAliasItem & { outcome: RememberOutcome };

/**
 * 同鍵 (platformId, kind, sourceTerm) の畳み込みと既存行の突合に使う。NUL 区切りは
 * purchases.ts の batchKey / rememberRoleAliases.ts の keyOf と同じ
 */
const keyOf = (platformId: number, kind: string, sourceTerm: string) =>
  `${platformId}\0${kind}\0${sourceTerm}`;

type Entry = { index: number; item: SiteTermAliasItem };

/**
 * sourceTerm を正規化し、同鍵は**後勝ち**で 1 件に畳む（値は最後のもの、位置は最初に現れた所）。
 * `index` は勝った item の元の位置で、400 の extra で「どの item か」を指すのに使う。
 * `rememberRoleAliases.ts` の foldItems と同型（鍵に kind が増えただけ）。
 */
function foldItems(items: readonly SiteTermAliasItem[]): Entry[] {
  const folded = new Map<string, Entry>();
  items.forEach((raw, index) => {
    const item: SiteTermAliasItem = { ...raw, sourceTerm: normalizeSourceTerm(raw.sourceTerm) };
    const key = keyOf(item.platformId, item.kind, item.sourceTerm);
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
 * platform / targetId の存在を**全件まとめて**検証する（item ごとに findUnique するとループ内
 * クエリになる）。targetId の検証先マスタは kind によって変わるので、kind ごとに集めて
 * `TARGET_MASTER[kind].findExistingIds` へ1回で渡す（kind は 'workFormat' / 'ageRating' の
 * 2 種類しかないので、混在していても最大 2 クエリで済む）。未登録は作らず 400
 * （`resolvePlatformId` / `rememberRoleAliases` と同じ姿勢 — 外部プロセス由来の id でマスタを増やさない）。
 */
async function assertReferencesExist(tx: Prisma.TransactionClient, entries: Entry[]) {
  const platformIds = [...new Set(entries.map((e) => e.item.platformId))];
  const platforms = await tx.platform.findMany({
    where: { id: { in: platformIds } },
    select: { id: true }
  });
  const knownPlatforms = new Set(platforms.map((p) => p.id));

  const idsByKind = new Map<SiteTermKind, Set<string>>();
  for (const { item } of entries) {
    const ids = idsByKind.get(item.kind) ?? new Set<string>();
    ids.add(item.targetId);
    idsByKind.set(item.kind, ids);
  }
  const knownTargetsByKind = new Map<SiteTermKind, Set<string>>(
    await Promise.all(
      [...idsByKind.entries()].map(
        async ([kind, ids]) =>
          [kind, await TARGET_MASTER[kind].findExistingIds(tx, [...ids])] as const
      )
    )
  );

  for (const { index, item } of entries) {
    if (!knownPlatforms.has(item.platformId)) {
      throw new HttpError(400, `未登録のプラットフォームです: ${item.platformId}`, {
        field: 'platformId',
        index,
        item
      });
    }
    if (!knownTargetsByKind.get(item.kind)?.has(item.targetId)) {
      throw new HttpError(400, `未登録の${TARGET_MASTER[item.kind].label}です: ${item.targetId}`, {
        field: 'targetId',
        index,
        item
      });
    }
  }
}

/**
 * 取り込みダイアログで人が選んだ「用語表記 → マスタ id」の対応をまとめて覚える（一括 upsert）。
 * `rememberRoleAliases`（役割版）と同型で、鍵に `kind` が増えているのが違いのすべて。
 *
 * 結果は畳んだ後の items と同じ順で、1 件ごとに `created` / `updated` / `unchanged` を返す。
 *
 * **全件検証してから、全件を 1 つの $transaction で書く。** 未登録の platformId / targetId が
 * 1 件でもあれば 400 で**1 行も書かない**（半端に残すと、どこまで覚えたか画面から分からない）。
 * 既存行の突合は `platformId in × kind in × sourceTerm in` の superset を 1 回引いて Map で
 * 完全一致だけ拾う（鍵ごとの findUnique を item 数だけ撃たない）。
 *
 * 件数上限（100）は呼び出し側の zod が持つ。ここは渡された分を全部処理する。
 */
export async function rememberSiteTerms(
  db: PrismaClient,
  items: readonly SiteTermAliasItem[]
): Promise<RememberSiteTermResult[]> {
  const entries = foldItems(items);
  if (entries.length === 0) return [];

  return db.$transaction(async (tx) => {
    await assertReferencesExist(tx, entries);

    const existing = await tx.siteTermAlias.findMany({
      where: {
        platformId: { in: [...new Set(entries.map((e) => e.item.platformId))] },
        kind: { in: [...new Set(entries.map((e) => e.item.kind))] },
        sourceTerm: { in: [...new Set(entries.map((e) => e.item.sourceTerm))] }
      },
      select: { id: true, platformId: true, kind: true, sourceTerm: true, targetId: true }
    });
    const byKey = new Map(existing.map((r) => [keyOf(r.platformId, r.kind, r.sourceTerm), r]));

    const results: RememberSiteTermResult[] = [];
    for (const { item } of entries) {
      const found = byKey.get(keyOf(item.platformId, item.kind, item.sourceTerm));
      if (!found) {
        await tx.siteTermAlias.create({ data: item });
        results.push({ ...item, outcome: 'created' });
      } else if (found.targetId !== item.targetId) {
        await tx.siteTermAlias.update({
          where: { id: found.id },
          data: { targetId: item.targetId }
        });
        results.push({ ...item, outcome: 'updated' });
      } else {
        results.push({ ...item, outcome: 'unchanged' });
      }
    }
    return results;
  });
}
