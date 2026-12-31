import { suggestSplit } from '../../src/utils/tagSplit';
import type { Prisma, PrismaClient } from './prismaClient';

type Db = PrismaClient | Prisma.TransactionClient;

interface NamedTag {
  id: number;
  isCostume: boolean;
}

/**
 * 未登録の `キャラA(制服)` を、登録済みの `キャラA` と `制服` の両方に読み替える。
 *
 * 組み合わせごとに別名を作らなくて済むようにするための規則。分けるのは次の全部を満たすときだけで、
 * 1 つでも外れれば結果に入れない（＝未登録のまま。推測で付けない）:
 * - 括弧が 1 組（読み方は画面の「分ける」と同じ `suggestSplit`）
 * - 括弧の外が、登録済みのタグ 1 つに決まる
 * - 括弧の中が、`TagCategory.autoSplit` の付いたカテゴリーのタグ 1 つに決まる
 *
 * **`names` がタグ名にも別名にも無いことは、呼ぶ側が先に確かめる**（人が決めた別名のほうが強い）。
 * 結果の鍵は渡した表記のまま、値は [括弧の外, 括弧の中] のタグ id。
 */
export async function lookupAutoSplitTagIds(
  names: readonly string[],
  db: Db
): Promise<Map<string, number[]>> {
  const candidates = names.flatMap((name) => {
    const split = suggestSplit(name.normalize('NFC'));
    return split?.inner.length === 1 ? [{ name, base: split.base, inner: split.inner[0]! }] : [];
  });
  const result = new Map<string, number[]>();
  if (candidates.length === 0) return result;

  const tagsByName = await loadTagsByName(
    [...new Set(candidates.flatMap(({ base, inner }) => [base, inner]))],
    db
  );
  for (const { name, base, inner } of candidates) {
    const outside = tagsByName.get(base) ?? [];
    const costume = tagsByName.get(inner) ?? [];
    if (outside.length !== 1 || costume.length !== 1 || !costume[0]!.isCostume) continue;
    result.set(name, [outside[0]!.id, costume[0]!.id]);
  }
  return result;
}

/** 名前 → タグ。`lookupTagIds` と同じく別名を先に見るが、同名のタグは 1 つに絞らず全部返す */
async function loadTagsByName(names: string[], db: Db): Promise<Map<string, NamedTag[]>> {
  const tagFields = { id: true, title: true, category: { select: { autoSplit: true } } } as const;
  const [aliases, tags] = await Promise.all([
    db.tagAlias.findMany({
      where: { name: { in: names } },
      select: { name: true, tag: { select: tagFields } }
    }),
    db.tag.findMany({ where: { title: { in: names } }, select: tagFields })
  ]);
  const byAlias = new Map<string, NamedTag[]>();
  const byTitle = new Map<string, NamedTag[]>();
  const push = (map: Map<string, NamedTag[]>, name: string, tag: (typeof tags)[number]) =>
    map.set(name, [
      ...(map.get(name) ?? []),
      { id: tag.id, isCostume: tag.category?.autoSplit === true }
    ]);
  for (const { name, tag } of aliases) push(byAlias, name, tag);
  for (const tag of tags) push(byTitle, tag.title, tag);
  return new Map([...byTitle, ...byAlias]);
}
