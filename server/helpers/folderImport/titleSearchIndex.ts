import { SIMILARITY_THRESHOLD } from '../titleCarryover/rankCandidates';
import { prepareQuery, similarityTo } from '../titleCarryover/titleSimilarity';

export interface TitleSearchHit {
  /** 渡した幹の並びでの番号 */
  row: number;
  score: number;
}

export interface TitleSearchIndex {
  /** 似ている行を近い順に返す（同じ近さなら渡した順）。閾値は類似の候補表示と同じ */
  search(stem: string): TitleSearchHit[];
}

/**
 * 題名の幹（`buildTitleStem`）の逆引き索引。
 *
 * 近さの計算は既存の `similarityTo` をそのまま使い、**比べる相手だけを絞る**。
 * 共有する 2 文字組が 1 つも無い相手の近さは 0 なので、絞っても結果は総当たりと変わらない。
 * 数万件の走査 × 数万件の採録を総当たりすると、10 億回規模の比較になるため。
 */
export function createTitleSearchIndex(stems: readonly string[]): TitleSearchIndex {
  const rowsByStem = new Map<string, number[]>();
  stems.forEach((stem, row) => {
    if (stem === '') return;
    const rows = rowsByStem.get(stem);
    if (rows) rows.push(row);
    else rowsByStem.set(stem, [row]);
  });

  const uniqueStems = [...rowsByStem.keys()];
  const idsByGram = new Map<string, number[]>();
  uniqueStems.forEach((stem, id) => {
    for (const gram of prepareQuery(stem).grams.keys()) {
      const ids = idsByGram.get(gram);
      if (ids) ids.push(id);
      else idsByGram.set(gram, [id]);
    }
  });

  return {
    search(stem) {
      const query = prepareQuery(stem);
      const targets = new Set<string>();
      for (const gram of query.grams.keys()) {
        for (const id of idsByGram.get(gram) ?? []) targets.add(uniqueStems[id]);
      }
      // 1 文字の幹は 2 文字組を持たないので、完全一致は別に拾う
      if (rowsByStem.has(stem)) targets.add(stem);

      const hits: TitleSearchHit[] = [];
      for (const target of targets) {
        const score = similarityTo(query, target);
        if (score < SIMILARITY_THRESHOLD) continue;
        for (const row of rowsByStem.get(target) ?? []) hits.push({ row, score });
      }
      return hits.sort((a, b) => b.score - a.score || a.row - b.row);
    }
  };
}
