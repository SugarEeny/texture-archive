/**
 * 区間の詳細調整モーダルで使う波形（peaks）の型と、バイナリ形式の定数。
 * サーバー（server/helpers/audio/peaks/・server/routes/mediaPeaks.ts）とフロント（src/utils/waveformPeaks.ts）が
 * 同じものを import する。写さないこと（境界を跨ぐ型は片方だけ増やしても型検査を通ってしまう）。
 *
 * バイナリ（.peaks）の並び（リトルエンディアン）:
 *   0  magic   'TAPK'（4B, ASCII）
 *   4  version uint16（PEAKS_FORMAT_VERSION）
 *   6  reserved uint16（0）
 *   8  bucketMicros uint32（1 区間の長さ。µs）
 *  12  count uint32（区間の数）
 *  16  durationMs uint32（集計した音声の長さ。ms）
 *  20  reserved uint32（0）
 *  24  本体: count 個の [min, max]（Int8 の対。-128〜127 に正規化した振幅）
 */

export const PEAKS_MAGIC = 'TAPK';
export const PEAKS_FORMAT_VERSION = 1;
export const PEAKS_HEADER_BYTES = 24;
/** 全体の粗い段の 1 区間の長さ（µs）。10ms */
export const PEAKS_BUCKET_MICROS = 10_000;

/** 生成状態。unsupported = 音声ストリームが無い */
export type PeaksStatus = 'ready' | 'pending' | 'failed' | 'unsupported';

/** GET /contents/:id/peaks の応答 */
export interface PeaksResponse {
  status: PeaksStatus;
  /** ready のときだけ。GET /contents/:id/peaks/file?name= に渡す */
  name?: string;
  /** ready のときだけ。1 区間の秒数 */
  bucketSec?: number;
  /** ready のときだけ。区間の数 */
  count?: number;
  /** status === 'pending' のときだけ付く、次回ポーリングまでの推奨間隔(ms) */
  retryAfterMs?: number;
}

/** 復号済みの peaks（全体の粗い段 / 窓の細かい段で共通） */
export interface WaveformPeaks {
  /** 先頭の区間が始まる時刻（秒）。全体なら 0 */
  startSec: number;
  /** 1 区間の秒数 */
  bucketSec: number;
  /** [min0, max0, min1, max1, ...] の Int8（長さ = 区間数 × 2） */
  data: Int8Array;
}

/** GET /contents/:id/peaks/window の上限 */
export const PEAKS_WINDOW_MAX_SEC = 30;
export const PEAKS_WINDOW_MAX_BUCKETS = 4096;
