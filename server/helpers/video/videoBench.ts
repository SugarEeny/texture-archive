import { SEGMENT_SECONDS, buildHlsArgs } from './transcodeArgs';
import {
  buildVideoEncodeArgs,
  selectEncoder,
  selectSoftwareEncoder,
  videoInputArgs
} from './encoderStrategy';
import type { OutputCodec } from './decidePlayback';

/**
 * 変換の速さを測る計測（server/scripts/videoBench.ts）の組み立てと読み取り。
 * 計測はアプリ本体と同じ引数の組み立て（buildHlsArgs / videoInputArgs / buildVideoEncodeArgs）を通す。
 * 別の引数で測ると「GPU の読み解きが本番だけ効いていない」のような食い違いを見逃すため。
 */

/** 試験動画の長さ（秒）。倍速の計算にも使う */
export const BENCH_SOURCE_SECONDS = 10;

/** 縮小先の高さ。再生画面で選ぶ画質のうち、低スペックの NAS で一番よく使われる想定 */
export const BENCH_HEIGHT = 720;

/** 試験動画の作り方（出力ファイル名を除く ffmpeg の引数） */
export interface BenchSource {
  name: string;
  fileName: string;
  args: string[];
}

const testInput = [
  '-f',
  'lavfi',
  '-i',
  `testsrc2=size=1920x1080:rate=30:duration=${BENCH_SOURCE_SECONDS}`
];

/** 1080p の h264・hevc 10bit と、GPU が読めない形式の代表として mpeg4 */
export const BENCH_SOURCES: readonly BenchSource[] = [
  {
    name: 'h264 1080p',
    fileName: 'h264.mp4',
    args: [...testInput, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p']
  },
  {
    name: 'hevc 10bit 1080p',
    fileName: 'hevc10.mp4',
    args: [
      ...testInput,
      '-c:v',
      'libx265',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p10le',
      '-x265-params',
      'log-level=error'
    ]
  },
  {
    name: 'mpeg4 1080p',
    fileName: 'mpeg4.mp4',
    args: [...testInput, '-c:v', 'mpeg4', '-q:v', '5']
  }
];

const BENCH_CODECS: readonly OutputCodec[] = ['h264', 'hevc'];

/** 測るエンコーダ: 出力コーデックごとに、本番で選ばれるもの（GPU 優先）と CPU のもの */
export function benchEncoders(available: string[]): string[] {
  const out: string[] = [];
  for (const codec of BENCH_CODECS) {
    for (const e of [selectEncoder(codec, available), selectSoftwareEncoder(codec, available)]) {
      if (e && !out.includes(e)) out.push(e);
    }
  }
  return out;
}

export interface BenchArgsInput {
  inputPath: string;
  encoder: string;
  height: number;
  outDir: string;
}

/** 本番の HLS の変換と同じ引数に、CPU 時間と実時間を出させる -benchmark を足す */
export function buildBenchArgs(o: BenchArgsInput): string[] {
  return [
    '-benchmark',
    ...buildHlsArgs({
      inputPath: o.inputPath,
      startIndex: 0,
      segmentSeconds: SEGMENT_SECONDS,
      videoInputArgs: videoInputArgs(o.encoder),
      videoEncodeArgs: buildVideoEncodeArgs(o.encoder, o.height),
      outDir: o.outDir
    })
  ];
}

export interface BenchResult {
  /** CPU 時間（user + sys、秒） */
  cpuSec: number;
  /** 実時間（秒） */
  realSec: number;
}

const BENCH_LINE = /bench: utime=([\d.]+)s stime=([\d.]+)s rtime=([\d.]+)s/;

/** ffmpeg の bench 行を読む。無ければ（途中で落ちた）null */
export function parseBenchmark(stderr: string): BenchResult | null {
  const m = BENCH_LINE.exec(stderr);
  if (!m) return null;
  const cpuSec = Math.round((Number(m[1]) + Number(m[2])) * 1000) / 1000;
  return { cpuSec, realSec: Number(m[3]) };
}

/**
 * 読み解きが CPU だったか。VAAPI は GPU が読めない形式だと ffmpeg が黙って CPU へ切り替え、
 * この印だけを残す（NAS の実機で確認）。VAAPI 以外は読み解きを GPU へ渡していない。
 */
export function usedSoftwareDecode(encoder: string, stderr: string): boolean {
  if (!encoder.endsWith('_vaapi')) return true;
  return /Failed setup for format vaapi/.test(stderr);
}

export interface BenchRow {
  source: string;
  encoder: string;
  result: BenchResult | null;
  softwareDecode: boolean;
}

/** 結果の表（タブ区切り）。倍速 = 試験動画の長さ ÷ 実時間 */
export function formatBenchTable(rows: BenchRow[]): string {
  const header = ['形式', 'エンコーダ', 'CPU 時間(s)', '実時間(s)', '倍速', '読み解き'];
  const lines = rows.map((r) => {
    if (!r.result) return [r.source, r.encoder, '-', '-', '-', '失敗'].join('\t');
    const speed = `${(BENCH_SOURCE_SECONDS / r.result.realSec).toFixed(1)}x`;
    return [
      r.source,
      r.encoder,
      r.result.cpuSec.toFixed(2),
      r.result.realSec.toFixed(2),
      speed,
      r.softwareDecode ? 'CPU' : 'GPU'
    ].join('\t');
  });
  return [header.join('\t'), ...lines].join('\n');
}
