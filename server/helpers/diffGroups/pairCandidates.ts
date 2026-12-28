import { hammingDistanceHex } from '../perceptualHash';
import { isDegenerateImageHash } from '../duplicates/fingerprintQuality';
import {
  DIFF_ASPECT_TOLERANCE,
  DIFF_MAX_CANDIDATE_PAIRS,
  DIFF_PREFILTER_MAX_DISTANCE_256
} from './diffGroupConstants';
import type { CandidatePair, FamilyPage } from './types';

/**
 * 家族（本体 + バリアント）のページ集合から、差分候補ペアをデコード無しで絞り込む。
 *
 * 前段の役目は「明らかに違う画像を、デコードせずに外す」こと。候補が 1 つも無い
 * ページはこの後デコードされない（漫画では大半がこれ）。判定は 2 つだけ:
 * ①縦横比が近いか（見開きと単ページの取り違えを防ぐ唯一の情報）
 * ②dHash256 のハミング距離が緩いしきい値以下か。
 * 実際に「同じ絵の差分か別画像か」を決めるのは後段（絶対差分による精査）で、
 * ここでは広めに候補を残す。
 */
export interface PairCandidatesResult {
  pairs: CandidatePair[];
  truncated: boolean;
  /** 縮退・空ハッシュを除いた、比較対象になったページ数 */
  eligible: number;
}

/** ページが比較対象として使えるか（ハッシュが空でなく、縮退していない） */
function isEligible(page: FamilyPage): boolean {
  if (page.pHash64 === '' || page.pHash256 === '') return false;
  return !isDegenerateImageHash(page.pHash64).degenerate;
}

/** 縦横比が近いか。どちらかが不明（null）なら検査を飛ばして true */
function aspectRatioClose(a: FamilyPage, b: FamilyPage): boolean {
  if (a.width == null || a.height == null || b.width == null || b.height == null) return true;
  const ra = a.width / a.height;
  const rb = b.width / b.height;
  return Math.abs(ra - rb) / ra <= DIFF_ASPECT_TOLERANCE;
}

export function collectDiffPairCandidates(pages: readonly FamilyPage[]): PairCandidatesResult {
  const eligibleIndices: number[] = [];
  for (let i = 0; i < pages.length; i++) {
    if (isEligible(pages[i])) eligibleIndices.push(i);
  }

  const pairs: CandidatePair[] = [];
  let truncated = false;

  outer: for (let x = 0; x < eligibleIndices.length; x++) {
    for (let y = x + 1; y < eligibleIndices.length; y++) {
      const i = eligibleIndices[x];
      const j = eligibleIndices[y];
      const a = pages[i];
      const b = pages[j];

      if (!aspectRatioClose(a, b)) continue;
      const distance = hammingDistanceHex(a.pHash256, b.pHash256);
      if (distance > DIFF_PREFILTER_MAX_DISTANCE_256) continue;

      if (pairs.length >= DIFF_MAX_CANDIDATE_PAIRS) {
        truncated = true;
        break outer;
      }
      pairs.push({ a: i, b: j, distance });
    }
  }

  return { pairs, truncated, eligible: eligibleIndices.length };
}
