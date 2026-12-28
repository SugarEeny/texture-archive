import { hammingDistanceHex } from '../perceptualHash';
import { bestBer } from './audioBer';
import {
  AUDIO_BER_THRESHOLD,
  AUDIO_MAX_OFFSET_FRAMES,
  VERIFY_DISTANCE,
  VERIFY_MIN_POINTS,
  VERIFY_MIN_RATIO,
  VIDEO_DURATION_TOLERANCE
} from './duplicateConstants';

/**
 * 候補ペアを精査する純粋関数。
 *
 * 候補生成（鳩の巣索引）は取りこぼさないことを優先していて偽陽性を多く含む。
 * ここで代表点どうしを実際に突き合わせて落とす。
 */

export interface WorkPoints {
  /** 代表点のハッシュ。同じ値が複数あってもよい（畳んで数える） */
  hashes: readonly string[];
  /** 動画の尺（ミリ秒）。画像では省略する */
  durationMs?: number;
}

export interface VerifyResult {
  /** 一致した代表点の数 */
  matched: number;
  /** 比較の分母。少ない側のユニーク代表点数 */
  compared: number;
  /** matched / compared */
  ratio: number;
  verified: boolean;
  /** 画面に出す根拠の文言 */
  reason: string;
}

/**
 * 画像・動画の代表点集合どうしを突き合わせる。
 *
 * 判定は**比率が主で、点数は下限としてのみ**使う。実データの cbz には 12 ページの
 * 作品があり代表点が 12 点しか取れないため、「16 点中 8 点」のような絶対値だけの
 * 基準では短編の重複が永久に検出されない。
 */
export function verifyImagePair(a: WorkPoints, b: WorkPoints): VerifyResult {
  const uniqueA = [...new Set(a.hashes)];
  const uniqueB = [...new Set(b.hashes)];
  const compared = Math.min(uniqueA.length, uniqueB.length);

  if (compared === 0) {
    return { matched: 0, compared: 0, ratio: 0, verified: false, reason: '代表点が無い' };
  }

  // 動画は尺で先に落とす。長さが倍も違うものを絵だけで同一とみなさない
  if (a.durationMs != null && b.durationMs != null) {
    const longer = Math.max(a.durationMs, b.durationMs);
    const gap = Math.abs(a.durationMs - b.durationMs) / longer;
    if (gap > VIDEO_DURATION_TOLERANCE) {
      return {
        matched: 0,
        compared,
        ratio: 0,
        verified: false,
        reason: `尺が ${(gap * 100).toFixed(0)}% 違う`
      };
    }
  }

  // 少ない側を走査する。多い側を基準にすると matched が compared を超えうる
  const [small, large] = uniqueA.length <= uniqueB.length ? [uniqueA, uniqueB] : [uniqueB, uniqueA];
  let matched = 0;
  for (const h of small) {
    if (large.some((o) => hammingDistanceHex(h, o) <= VERIFY_DISTANCE)) matched++;
  }

  const ratio = matched / compared;
  const verified = ratio >= VERIFY_MIN_RATIO && matched >= VERIFY_MIN_POINTS;
  return {
    matched,
    compared,
    ratio,
    verified,
    reason: `代表点 ${compared} 点中 ${matched} 点が一致`
  };
}

/** 音声 1 トラックぶんの raw 指紋 */
export interface AudioTrackPoints {
  fileIndex: number;
  words: readonly number[];
}

/**
 * 音声のトラック集合どうしを突き合わせる。
 *
 * 画像と違って**点数の下限（VERIFY_MIN_POINTS）は使わない**。音声作品の平均
 * ファイル数は実測で voice 2.89 / audio 15.0 で、2 トラックしか無い作品が普通にある。
 * 3 点の下限を課すとそういう作品の重複が永久に検出されない。
 *
 * 下限を外しても安全なのは、BER の分離マージンが大きいため。実測で同一音源は
 * 0〜2.04%、別トラックは 44〜50% と 20 倍以上離れており、1 トラックの一致でも
 * dHash より遥かに強い根拠になる。
 *
 * 縮退トラック（無音・単調音）は指紋を保存する時点で弾いてあるので、ここには来ない。
 */
export function verifyAudioPair(
  a: readonly AudioTrackPoints[],
  b: readonly AudioTrackPoints[]
): VerifyResult {
  const compared = Math.min(a.length, b.length);
  if (compared === 0) {
    return {
      matched: 0,
      compared: 0,
      ratio: 0,
      verified: false,
      reason: 'ハッシュのあるトラックが無い'
    };
  }

  // 少ない側を走査する。多い側を基準にすると matched が compared を超えうる
  const [small, large] = a.length <= b.length ? [a, b] : [b, a];
  let matched = 0;
  for (const t of small) {
    const hit = large.some((o) => {
      const r = bestBer(t.words, o.words, { maxOffsetFrames: AUDIO_MAX_OFFSET_FRAMES });
      return r !== null && r.ber <= AUDIO_BER_THRESHOLD;
    });
    if (hit) matched++;
  }

  const ratio = matched / compared;
  return {
    matched,
    compared,
    ratio,
    verified: ratio >= VERIFY_MIN_RATIO,
    reason: `${compared} トラック中 ${matched} トラックが一致`
  };
}
