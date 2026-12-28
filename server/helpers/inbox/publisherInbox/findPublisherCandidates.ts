import type { PrismaClient } from '../../prismaClient';
import type { PublisherCandidateMatch, PublisherTargetRow } from './mergePublisherInbox';

/**
 * 届いた名前から Publisher の候補を一括で引く（`GET /inbox/publishers` の未確定の行用）。
 *
 * 規則は `lookupPublisherId` と同じ（NFC の完全一致、本名 → 別名。かなを区別する照合キーは使わない）。
 * 行ごとに引くと問い合わせが行数に比例するので、本名 1 回 + 別名 1 回（`IN` は区切る）で引いて
 * メモリで突き合わせる。共有の `lookupPublisherId` は、それをモックする他のテストのため変えない。
 *
 * 戻り値の鍵は**渡された名前そのまま**（NFD で届いても、呼び出し側が同じ文字列で引ける）。
 */

/** SQLite の変数の上限に余裕を持たせた `IN` の区切り */
const IN_CHUNK = 500;

const select = { id: true, name: true, iconPath: true, nameReading: true } as const;

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function findPublisherCandidates(
  db: PrismaClient,
  names: readonly string[]
): Promise<Map<string, PublisherCandidateMatch>> {
  const out = new Map<string, PublisherCandidateMatch>();
  if (names.length === 0) return out;
  const parts = chunk([...new Set(names.map((n) => n.normalize('NFC')))], IN_CHUNK);
  const [byName, byAlias] = await Promise.all([
    Promise.all(
      parts.map((part) => db.publisher.findMany({ where: { name: { in: part } }, select }))
    ),
    Promise.all(
      parts.map((part) =>
        db.publisherAlias.findMany({
          where: { name: { in: part } },
          select: { name: true, publisher: { select } }
        })
      )
    )
  ]);
  const nameMap = new Map<string, PublisherTargetRow>(byName.flat().map((p) => [p.name, p]));
  const aliasMap = new Map<string, PublisherTargetRow>(
    byAlias.flat().map((a) => [a.name, a.publisher])
  );
  for (const original of names) {
    const nfc = original.normalize('NFC');
    const byN = nameMap.get(nfc);
    if (byN) {
      out.set(original, { target: byN, via: 'name' });
      continue;
    }
    const byA = aliasMap.get(nfc);
    if (byA) out.set(original, { target: byA, via: 'alias' });
  }
  return out;
}
