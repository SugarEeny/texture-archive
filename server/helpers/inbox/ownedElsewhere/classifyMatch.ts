import { SIMILARITY_THRESHOLD } from '../../titleCarryover/rankCandidates';
import { prepareQuery, similarityTo } from '../../titleCarryover/titleSimilarity';
import { volumesConflict, type TitleInfo } from './titleCompare';

/** 理由の語彙。reasons はこの順に並べる */
export const REASONS = ['linked', 'publisher', 'creator', 'title', 'similarTitle'] as const;
export type Reason = (typeof REASONS)[number];
export type Confidence = 'match' | 'candidate';

export interface Verdict {
  confidence: Confidence;
  reasons: Reason[];
  /** 幹の類似度（key 一致なら 1）。並べ替えのタイブレーク用 */
  score: number;
}

/** publisher / creator の判定は呼び出し側が行い、ここには真偽だけ渡す */
export interface MatchSignals {
  linked: boolean;
  publisher: boolean;
  creator: boolean;
}

export const MAX_MATCHES = 10;

function ordered(reasons: Iterable<Reason>): Reason[] {
  const set = new Set(reasons);
  return REASONS.filter((r) => set.has(r));
}

/**
 * 照会の題名と相手の作品・採録を判定する。
 * linked（人が結んだ関係）は巻数の食い違いより優先する。サイトごとに「上」と「1」のように
 * 巻数表記が違うため。それ以外は巻数違いを match にも candidate にもしない。
 * 題名の類似だけでは出さず、publisher / creator の裏付けを要する。
 */
export function classify(query: TitleInfo, target: TitleInfo, s: MatchSignals): Verdict | null {
  const keyEqual = query.key !== '' && query.key === target.key;
  const similarity = keyEqual ? 1 : similarityTo(prepareQuery(query.stem), target.stem);
  const similar = similarity >= SIMILARITY_THRESHOLD;
  const reasons = (extra: Reason[]): Reason[] => ordered(extra);
  const base: Reason[] = [];
  if (s.publisher) base.push('publisher');
  if (s.creator) base.push('creator');

  if (s.linked) {
    const extra: Reason[] = ['linked', ...base];
    if (keyEqual) extra.push('title');
    if (similar) extra.push('similarTitle');
    return { confidence: 'match', reasons: reasons(extra), score: similarity };
  }
  if (volumesConflict(query.volume, target.volume)) return null;
  if (keyEqual) {
    const confidence: Confidence = s.publisher ? 'match' : 'candidate';
    return { confidence, reasons: reasons([...base, 'title']), score: 1 };
  }
  if ((s.publisher || s.creator) && similar) {
    return {
      confidence: 'candidate',
      reasons: reasons([...base, 'similarTitle']),
      score: similarity
    };
  }
  return null;
}

/** 同じ作品の本体と子が別々に当たったのを 1 件に畳む */
export function mergeVerdicts(a: Verdict, b: Verdict): Verdict {
  return {
    confidence: a.confidence === 'match' || b.confidence === 'match' ? 'match' : 'candidate',
    reasons: ordered([...a.reasons, ...b.reasons]),
    score: Math.max(a.score, b.score)
  };
}

function compare(a: { verdict: Verdict; id: number }, b: { verdict: Verdict; id: number }): number {
  const rank = (x: Verdict): number => (x.confidence === 'match' ? 1 : 0);
  const linked = (x: Verdict): number => (x.reasons.includes('linked') ? 1 : 0);
  return (
    rank(b.verdict) - rank(a.verdict) ||
    linked(b.verdict) - linked(a.verdict) ||
    b.verdict.reasons.length - a.verdict.reasons.length ||
    b.verdict.score - a.verdict.score ||
    b.id - a.id
  );
}

/** 並べてから切る（先に切ると末尾にいる最良が落ちる） */
export function rankMatches<T extends { verdict: Verdict; id: number }>(
  items: T[],
  limit = MAX_MATCHES
): T[] {
  return [...items].sort(compare).slice(0, limit);
}
