import { CLIP_KEYFRAME_SEC, type ClipWindow } from './clipWindow';
import { videoFilterArgs } from './encoderStrategy';

export interface ClipArgsInput {
  inputPath: string;
  window: ClipWindow;
  /** 音声ストリーム内の 0 始まり相対 index（-map 0:a:N の N） */
  audioTrackIndex: number;
  /** `-i` の前に置く引数（encoderStrategy.videoInputArgs の出力）。省略時は無し */
  videoInputArgs?: string[];
  /** buildClipVideoEncodeArgs の出力 */
  videoEncodeArgs: string[];
  outPath: string;
}

/** 窓の長さを切る引数。コマ数が分かれば映像は `-frames:v`・音声は N/fps 秒ちょうど */
function clipLengthArgs(w: ClipWindow): string[] {
  if (w.frameCount && w.fps) {
    return ['-t', (w.frameCount / w.fps).toFixed(6), '-frames:v', String(w.frameCount)];
  }
  return ['-t', String(w.endSec - w.startSec)];
}

/**
 * A-B 区間クリップ生成の ffmpeg 引数を組み立てる純粋関数（transcodeArgs.ts と同型）。
 * 出力は「0 始まり・A-B ちょうど・B フレーム無し・0.5 秒ごとの断片 MP4（fMP4）」。
 * フロントが MSE で同じ断片を timestampOffset をずらして繰り返し追記し、継ぎ目なしで
 * ループさせるため、時刻が絶対時刻ではなく 0 から始まる必要がある。
 * - `-ss`（入力シーク）は `-i` より前。`-t`（相対の尺）で A-B の長さだけ切る。
 *   `-copyts` は使わない（出力の時刻を 0 始まりにするため）
 * - `-force_key_frames` は `CLIP_KEYFRAME_SEC` 刻み。出力が 0 始まりなので式の `t` も 0 基準で、
 *   各断片の先頭が必ずキーフレームになる（映像エンコード引数側で `-bf 0` も付ける）
 * - `-movflags frag_keyframe+empty_moov+default_base_moof` で断片 MP4 にする
 *   （`+faststart` は断片では意味が無いので付けない）
 * - **音声は `-c:a copy` を使わず再エンコードする**（`-c:a aac -b:a 192k -ac 2`）。
 *   `-ss` は入力シークのため、映像は再エンコードにより自動で正確な窓開始まで
 *   デコード破棄されるが、**`-c:a copy`（無デコード）の音声にはその補正が掛からず、
 *   直前のキーフレーム側から始まってしまう**（実測: 8秒間隔キーフレームのソースで
 *   最大 7 秒ズレ）。音声も再エンコードすれば窓開始 +24ms 程度に収まる
 */
export function buildClipArgs(o: ClipArgsInput): string[] {
  return [
    '-y',
    '-ss',
    String(o.window.startSec),
    ...(o.videoInputArgs ?? []),
    '-i',
    o.inputPath,
    // fps が分かる窓はコマ数ちょうどで切る。-t（ms に丸めた尺）だけだと境界のコマが
    // 1 つ余計に入って映像だけ 1 コマ長くなり、音声（-t どおり）との差で継ぎ目に穴ができる
    ...clipLengthArgs(o.window),
    '-map',
    '0:V:0',
    '-map',
    `0:a:${o.audioTrackIndex}?`,
    ...o.videoEncodeArgs,
    '-force_key_frames',
    `expr:gte(t,n_forced*${CLIP_KEYFRAME_SEC})`,
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ac',
    '2',
    '-muxdelay',
    '0',
    '-muxpreload',
    '0',
    '-movflags',
    'frag_keyframe+empty_moov+default_base_moof',
    '-f',
    'mp4',
    o.outPath
  ];
}

/** ソースに対して確保する余裕。1.5 を超えても videotoolbox の品質は頭打ちになる（下記実測） */
const CLIP_BITRATE_HEADROOM = 1.5;
/** 極端に低ビットレートなソースでもこれ以上は落とさない（kbps） */
const CLIP_BITRATE_FLOOR_KBPS = 2000;
/** 高ビットレート素材でキャッシュ（1GiB LRU）を食い潰さないための上限（kbps） */
const CLIP_BITRATE_CEIL_KBPS = 24000;
/** ソースのビットレートが算出できないときの既定。劣化させない側へ倒す（kbps） */
const CLIP_BITRATE_FALLBACK_KBPS = 8000;

/**
 * クリップの目標映像ビットレート（kbps）を、ソースの実測平均ビットレートから決める純粋関数。
 * `ContentFile` の `fileSize`(bytes) と `length`(ms) だけで出せるので ffprobe を足さずに済む
 * （`bytes * 8 / ms` はそのまま kbps。実測: 9,354,701B / 19,583ms = 3,821kbps は
 * ffprobe の `format.bit_rate` と一致した）。音声ぶんも含んだ値だが、余裕倍率に吸収される。
 */
export function clipTargetBitrateKbps(
  fileSizeBytes: number | null,
  durationMs: number | null
): number {
  if (!fileSizeBytes || !durationMs || fileSizeBytes <= 0 || durationMs <= 0) {
    return CLIP_BITRATE_FALLBACK_KBPS;
  }
  const target = Math.round(((fileSizeBytes * 8) / durationMs) * CLIP_BITRATE_HEADROOM);
  return Math.min(CLIP_BITRATE_CEIL_KBPS, Math.max(CLIP_BITRATE_FLOOR_KBPS, target));
}

/**
 * クリップ生成用の映像エンコード引数。
 * HLS 配信向けの `encoderStrategy.buildVideoEncodeArgs`（配信画質の 6000kbps / CRF 21）は
 * 流用しない — こちらは配信画質ではなく高速な A-B ループ切り出しが目的で、
 * 品質を落とす理由が無いため SW は CRF 18 固定にする。
 *
 * **HW エンコーダにはビットレートを必ず明示する**（`encoderStrategy.buildVideoEncodeArgs`
 * と同じ作法）。無指定だと videotoolbox は既定の低ビットレートで回り、**静かに劣化した
 * クリップが出来る**（実測: 2560×1440 / ソース 3,821kbps の素材で 833kbps・ソースとの
 * PSNR 31.3dB ＝ 目視で分かる劣化。`-crf 18` は SW 分岐にしか効かないので Mac では
 * 常にこちらを通っていた）。ソース×1.5 を渡すと 39.4dB まで戻る（×2 でも 39.6dB で
 * 頭打ちのため 1.5 で止める。参考: libx264 CRF 18 は 40.5dB）。
 *
 * VAAPI の GPU へ渡すフィルターは `encoderStrategy.videoFilterArgs` に任せる（`-i` の前の装置の指定は
 * 呼び出し側が `videoInputArgs` で渡す）。
 *
 * 全エンコーダに `-bf 0`（B フレーム無し）を付ける。
 *
 * HW エンコーダは `-force_key_frames` を無視することがあるため、
 * 保険として GOP 長を `-g <round(fps*CLIP_KEYFRAME_SEC)>` でも明示する。
 */
export function buildClipVideoEncodeArgs(
  encoder: string,
  fps: number | null,
  targetKbps: number
): string[] {
  if (encoder === 'libx264' || encoder === 'libx265') {
    return [
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '18',
      '-bf',
      '0',
      '-pix_fmt',
      'yuv420p'
    ];
  }
  const args = [
    '-c:v',
    encoder,
    ...videoFilterArgs(encoder, null),
    '-b:v',
    `${targetKbps}k`,
    '-maxrate',
    `${Math.round(targetKbps * 1.5)}k`,
    '-bufsize',
    `${targetKbps * 2}k`,
    // B フレームを作らない（コンポジション時刻ずれが無く、断片ごとに独立して追記できる）
    '-bf',
    '0'
  ];
  if (fps && fps > 0) {
    args.push('-g', String(Math.max(1, Math.round(fps * CLIP_KEYFRAME_SEC))));
  }
  return args;
}
