/**
 * 索引のバケットから候補ペアを作る。
 *
 * 作品を主語にして「この作品に似た作品は？」と 1 件ずつ引くのではなく、
 * **バケットを主語にして走査する**。バケットの大きさは索引を組んだ時点で分かって
 * いるので、総コスト Σ C(n,2) が事前に計算でき、上限も掛けられる。
 */

/** 候補ペア。hits = 何ブロックで当たったか（＝一致の強さ） */
export interface PairHit {
  a: number;
  b: number;
  hits: number;
}

export interface CollectPairsResult {
  /** hits の多い順。同数なら a, b の昇順で安定させる */
  pairs: PairHit[];
  /** 上限に達して新規ペアの追加を止めたか。silent cap を作らないため呼び出し側へ返す */
  truncated: boolean;
}

export interface CollectPairsOptions {
  maxCandidatePairs: number;
  /**
   * これ未満のヒット数のペアは捨てる（既定 1 = 絞らない）。
   *
   * 16bit ブロックの偶然一致はほぼ 1 ブロックだけで起きる。実測では無関係ペアの
   * hits≥2 は 0.3% しかないのに対し、本物の重複は作品あたり 16 点の代表点それぞれが
   * ヒットを稼ぐので合計 hits が 19〜34 に達する。2 を指定すると候補が
   * 170 倍ほど減り、それでいて本物は取りこぼさない。
   */
  minHits?: number;
}

/**
 * @param options.maxCandidatePairs 生成するペアの上限。超えたら打ち切って truncated を立てる。
 *   **小さいバケットから先に展開する** — 大きいバケットは「たまたま同じ 16bit を持つ」
 *   だけの曖昧な一致で、小さいバケットほど具体的な一致になる。大きい方に上限を
 *   食われて強い候補を取りこぼすのを避ける。
 */
export function collectPairs(
  buckets: ReadonlyMap<string, readonly number[]>,
  options: CollectPairsOptions
): CollectPairsResult {
  const minHits = options.minHits ?? 1;
  const counts = new Map<string, PairHit>();
  let truncated = false;

  const ordered = [...buckets.values()].sort((x, y) => x.length - y.length);

  for (const ids of ordered) {
    if (ids.length < 2) continue;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = ids[i] < ids[j] ? ids[i] : ids[j];
        const b = ids[i] < ids[j] ? ids[j] : ids[i];
        const key = `${a}:${b}`;
        const found = counts.get(key);
        if (found) {
          found.hits++;
          continue;
        }
        if (counts.size >= options.maxCandidatePairs) {
          // 新規ペアの追加は止めるが、既に見つけたペアのヒット数は数え続ける。
          // ここで走査ごと打ち切ると、上限付近で見つかったペアの hits が
          // 過小評価され、minHits のフィルタで本物が落ちる
          truncated = true;
          continue;
        }
        counts.set(key, { a, b, hits: 1 });
      }
    }
  }

  const pairs = [...counts.values()]
    .filter((p) => p.hits >= minHits)
    .sort((x, y) => y.hits - x.hits || x.a - y.a || x.b - y.b);
  return { pairs, truncated };
}
