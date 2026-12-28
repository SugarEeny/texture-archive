/**
 * 長さ比の下限。これ未満は Dice を計算せず 0 にする。
 * 長さ比 r の Dice 上限は 2r/(1+r) なので、r < 0.5 では上限 0.67 未満
 * → 運用閾値 0.6（rankCandidates.SIMILARITY_THRESHOLD）に届かず、結果は変わらない。
 */
const LENGTH_RATIO_FLOOR = 0.5;

/** クエリ側の bigram を1回だけ組み立てた形。全候補で使い回す */
export interface PreparedQuery {
  /** bigram → 出現回数の多重集合 */
  grams: Map<string, number>;
  /** bigram の総数（= stem.length - 1） */
  total: number;
  /** 元の幹（完全一致の短絡に使う） */
  stem: string;
}

/** 幹から bigram の多重集合（bigram → 出現回数）を作る */
function countBigrams(stem: string): Map<string, number> {
  const grams = new Map<string, number>();
  for (let i = 0; i + 1 < stem.length; i += 1) {
    const gram = stem.slice(i, i + 2);
    grams.set(gram, (grams.get(gram) ?? 0) + 1);
  }
  return grams;
}

/**
 * クエリの幹から bigram の多重集合を作る。
 * 候補ごとに作り直さず、`similarityTo` へ使い回すこと。
 */
export function prepareQuery(stem: string): PreparedQuery {
  return { grams: countBigrams(stem), total: Math.max(stem.length - 1, 0), stem };
}

/**
 * クエリの幹と候補の幹の Dice 係数（0..1）。
 * `2 * Σ_g min(countA(g), countB(g)) / (|A| + |B|)`、`|A| = a.length - 1`。
 */
export function similarityTo(query: PreparedQuery, targetStem: string): number {
  // 空の幹は「空どうし」でも一致扱いにしない（全件マッチを作らないため完全一致より先に見る）
  if (query.stem === '' || targetStem === '') return 0;
  // 完全一致はここで短絡する。1文字の幹（bigram を作れない）も正しく 1 になる
  if (query.stem === targetStem) return 1;
  // ここへ来た時点で不一致。bigram が作れない幹は分母が 0 になるため 0 で返す
  if (query.stem.length < 2 || targetStem.length < 2) return 0;
  // 長さが違いすぎる組は Dice を組み立てるまでもなく閾値へ届かない（枝刈り）
  const shorter = Math.min(query.stem.length, targetStem.length);
  const longer = Math.max(query.stem.length, targetStem.length);
  if (shorter / longer < LENGTH_RATIO_FLOOR) return 0;
  const targetGrams = countBigrams(targetStem);
  let shared = 0;
  for (const [gram, count] of query.grams) {
    shared += Math.min(count, targetGrams.get(gram) ?? 0);
  }
  return (2 * shared) / (query.total + (targetStem.length - 1));
}
