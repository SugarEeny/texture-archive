import type { Confidence, Reason } from './classifyMatch';

/**
 * 照会の応答の型。金額の項目を持たない（inbox:read の権限で返すため。money 権限が要る値は載せない）。
 */

/** 持っている事実 1 件。purchasedAt は ISO 日時、時刻が不明なら YYYY-MM-DD */
export interface OwnedFact {
  platform: string | null;
  purchasedAt: string | null;
}

export interface OwnedSelf {
  content: { id: number; title: string } | null;
  collectedId: number | null;
  owned: OwnedFact[];
  /**
   * 行の顔になる絵。作品の行なら作品一覧と同じ絵（`/inbox/owned-elsewhere/contents/:id/thumbnail`）、
   * 採録だけの行なら採録のサムネイル（`/inbox/collected/:id/thumbnail`）。どちらも inbox:read の
   * Bearer で読める。絵が無ければ null（作品に絵が無いとき採録の絵で代わりにしない）
   */
  thumbnailUrl: string | null;
}

export interface OwnedMatch extends OwnedSelf {
  confidence: Confidence;
  reasons: Reason[];
}

export interface OwnedElsewhereResult {
  self: OwnedSelf | null;
  matches: OwnedMatch[];
}

export interface OwnedElsewhereResponse {
  results: OwnedElsewhereResult[];
}
