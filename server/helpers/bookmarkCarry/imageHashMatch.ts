import { VERIFY_DISTANCE } from '../duplicates/duplicateConstants';
import { isDegenerateImageHash } from '../duplicates/fingerprintQuality';
import { hammingDistanceHex } from '../perceptualHash';
import { unitKey, type CarryUnit } from './planBookmarkCarry';

interface Pair {
  oldKey: string;
  next: CarryUnit;
  d256: number;
  d64: number;
}

const usable = (u: CarryUnit): boolean =>
  !!u.hash64 && !!u.hash256 && !isDegenerateImageHash(u.hash64).degenerate;

const dist = (a: string, b: string): number | null =>
  a.length === b.length ? hammingDistanceHex(a, b) : null;

/** 旧ページ 1 枚の候補（dHash64 が VERIFY_DISTANCE 以内）を dHash256 の近い順に返す */
function candidatesOf(oldKey: string, old: CarryUnit, news: readonly CarryUnit[]): Pair[] {
  const out: Pair[] = [];
  for (const next of news) {
    const d64 = dist(old.hash64 as string, next.hash64 as string);
    const d256 = dist(old.hash256 as string, next.hash256 as string);
    if (d64 === null || d256 === null || d64 > VERIFY_DISTANCE) continue;
    out.push({ oldKey, next, d256, d64 });
  }
  return out.sort((a, b) => a.d256 - b.d256 || a.d64 - b.d64);
}

/**
 * 名前で付け替えられなかった旧ページを、知覚ハッシュで新しいページへ当てる（旧キー → 新ページ）。
 * 候補は dHash64 の距離 ≤ VERIFY_DISTANCE。dHash256 が最も近い 1 つに決まれば当てる（同点は不成立）。
 * 縮退したハッシュは使わない。新ページ 1 つには 1 つの旧ページだけを、距離の小さい順に貪欲に割り当てる。
 */
export function matchPagesByHash(
  oldUnmatched: readonly CarryUnit[],
  newUnclaimed: readonly CarryUnit[]
): Map<string, CarryUnit> {
  const news = newUnclaimed.filter(usable);
  const lists: Pair[][] = [];
  for (const old of oldUnmatched) {
    const key = unitKey('page', old);
    if (key === null || !usable(old)) continue;
    const list = candidatesOf(key, old, news);
    if (list.length === 0) continue;
    if (list.length > 1 && list[0].d256 === list[1].d256) continue;
    lists.push(list);
  }
  // 各旧ページの本命の距離が小さいものから確定させる。取られていたら次点へ
  const taken = new Set<CarryUnit>();
  const result = new Map<string, CarryUnit>();
  const order = lists
    .flatMap((l) => l.map((p, rank) => ({ p, rank })))
    .sort((a, b) => a.p.d256 - b.p.d256 || a.rank - b.rank || a.p.d64 - b.p.d64);
  for (const { p } of order) {
    if (result.has(p.oldKey) || taken.has(p.next)) continue;
    result.set(p.oldKey, p.next);
    taken.add(p.next);
  }
  return result;
}
