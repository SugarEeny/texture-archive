/**
 * 鳩の巣原理による多重索引。
 *
 * 5,000 作品規模では全作品 × 全作品の総当たりが成立しない。BK-tree も、重複判定に
 * 必要な距離まで閾値を上げると枝刈りがほぼ効かず実質 O(N) の線形走査になる
 * （実測: 20 万行・閾値 10 で訪問率 73% / 111ms per クエリ）。
 *
 * 代わりに 64bit を 4×16bit のブロックへ割る。ハミング距離 d ≤ 3 なら、3 個の
 * ビット差を 4 ブロックへ配ったとき必ずどれか 1 ブロックは差 0 になる（鳩の巣原理）。
 * よって「各ブロックの完全一致」で候補を出せば、距離 3 以内のペアは取りこぼさない。
 *
 * 距離 4 以上は保証範囲の外だが、実測では揺れがブロックに偏るため実際はもっと広く
 * 拾える（webp q60 で平均距離 5.92 でも 76% のページが 1 ブロック一致した）。
 * 作品は代表点を複数持ち 1 点でも当たれば候補に挙がるので、取りこぼしは事実上ゼロ。
 */

import { isDegenerateImageHash } from './fingerprintQuality';

export type FingerprintKind = 'image' | 'video' | 'audio';

/** 画像・動画の dHash64 を割るブロック数。距離 BLOCK_COUNT-1 までを保証する */
const BLOCK_COUNT = 4;
/** 1 ブロックあたりの hex 桁数（64bit / 4 ブロック = 16bit = 4 桁） */
const BLOCK_HEX_LEN = 4;

/**
 * 指紋 1 点を索引に載せるためのキー列を返す。
 * どれか 1 つでも相手と一致すれば、そのペアは候補になる。
 */
export function blockKeysFor(kind: FingerprintKind, hash: string): string[] {
  // 音声（Chromaprint のサブ指紋）は同一音源なら 78.5% が距離 0 で一致するため
  // 近傍探索が要らない。分割せず完全一致で引く
  if (kind === 'audio') return [hash];

  const keys: string[] = [];
  for (let i = 0; i < BLOCK_COUNT; i++) {
    keys.push(hash.substring(i * BLOCK_HEX_LEN, (i + 1) * BLOCK_HEX_LEN));
  }
  return keys;
}

/** 索引に載せる指紋 1 点 */
export interface FingerprintRow {
  contentId: number;
  kind: FingerprintKind;
  ordinal: number;
  hash: string;
}

export interface BlockIndexStats {
  /** 索引に載せた指紋の点数（縮退と作品内重複を除いた後） */
  rows: number;
  /** 情報量が無くて載せなかった点数 */
  degenerateSkipped: number;
  /** 上限を超えて丸ごと捨てたバケット数 */
  droppedBuckets: number;
  /** 捨てたバケットに入っていた作品参照の総数 */
  droppedRows: number;
  /** ブロックごとの偏り。**捨てる前**の実態を出す（捨てた後だと偏りが見えない） */
  perBlock: { blockNo: number; distinctKeys: number; maxBucket: number }[];
}

export interface BlockIndex {
  /** `${kind}:${blockNo}:${key}` → その値を持つ contentId（作品内で重複しない） */
  buckets: Map<string, number[]>;
  stats: BlockIndexStats;
}

const blockCountFor = (kind: FingerprintKind): number => (kind === 'audio' ? 1 : BLOCK_COUNT);

/**
 * 指紋の集合から候補生成用の索引を組む。
 *
 * DB の index ではなくメモリ上の Map を使う。代表点方式なら索引は数万行しかなく、
 * 1 クエリで読めるうえ、**上限で捨てたバケット数を 1 パスで数えられる**
 * （SQL の HAVING では捨てた数を数えるのに二度引きになる）。候補生成が DB 非依存の
 * 純粋関数になるのでテストも軽い。
 *
 * @param options.bucketLimit これを超えるバケットは丸ごと捨てる。真っ白なページのように
 *   同じ値へ潰れた指紋が数万件集まると、そのバケットだけで候補ペアが爆発するため。
 *   4 ブロックのうち 1 つでも生き残れば距離 3 以内のペアは拾えるので取りこぼしは限定的。
 */
export function buildBlockIndex(
  rows: readonly FingerprintRow[],
  options: { bucketLimit: number }
): BlockIndex {
  const sets = new Map<string, Set<number>>();
  const seen = new Set<string>();
  let degenerateSkipped = 0;
  let kept = 0;
  let maxBlocks = 0;

  for (const r of rows) {
    // 音声の縮退はトラック単位で指紋を保存する前に落としてあるので、ここでは
    // 画像・動画のビット偏りだけを見る
    if (r.kind !== 'audio' && isDegenerateImageHash(r.hash).degenerate) {
      degenerateSkipped++;
      continue;
    }
    // 同じ作品の同じハッシュは 1 回だけ（静止画的な動画で同一フレームが並ぶ）
    const dedupeKey = `${r.contentId}:${r.kind}:${r.hash}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    kept++;

    const blocks = blockCountFor(r.kind);
    if (blocks > maxBlocks) maxBlocks = blocks;

    const keys = blockKeysFor(r.kind, r.hash);
    for (let blockNo = 0; blockNo < keys.length; blockNo++) {
      const bucketKey = `${r.kind}:${blockNo}:${keys[blockNo]}`;
      let bucket = sets.get(bucketKey);
      if (!bucket) {
        bucket = new Set();
        sets.set(bucketKey, bucket);
      }
      bucket.add(r.contentId);
    }
  }

  // 統計は捨てる前に取る
  const perBlock = Array.from({ length: maxBlocks }, (_, blockNo) => {
    let distinctKeys = 0;
    let maxBucket = 0;
    for (const [key, ids] of sets) {
      if (Number(key.split(':')[1]) !== blockNo) continue;
      distinctKeys++;
      if (ids.size > maxBucket) maxBucket = ids.size;
    }
    return { blockNo, distinctKeys, maxBucket };
  });

  const buckets = new Map<string, number[]>();
  let droppedBuckets = 0;
  let droppedRows = 0;
  for (const [key, ids] of sets) {
    if (ids.size > options.bucketLimit) {
      droppedBuckets++;
      droppedRows += ids.size;
      continue;
    }
    buckets.set(key, [...ids]);
  }

  return {
    buckets,
    stats: { rows: kept, degenerateSkipped, droppedBuckets, droppedRows, perBlock }
  };
}
