/**
 * seed の音声・動画を ffmpeg で作るときの引数（純関数）。
 *
 * 実行は avGenerate.ts。ここは配列を返すだけで、プロセスもファイルも触らない。
 * 音はトラックごとに変える（周波数列と anoisesrc の seed）。同じ音だと fpcalc が別作品を
 * 同一と判定してしまうため。動画の音声も同じ作り方。
 */
import { createRandom, randomInt } from './seedRandom';

export interface AudioTags {
  title: string;
  album: string;
  track: number;
  artist?: string;
}

export interface AudioArgsInput {
  outPath: string;
  durationMs: number;
  seed: string;
  channels: 1 | 2;
  bitrateKbps: number;
  tags: AudioTags;
}

export interface VideoArgsInput {
  outPath: string;
  durationMs: number;
  /** 作品ごとの背景 PNG（呼び出し側が作る） */
  backgroundPng: string;
  seed: string;
  /** true なら音声 2 本（「声あり」「声なし」） */
  dualAudio: boolean;
  /**
   * true なら HEVC（hvc1）+ Opus の mkv。入れ物も音声も直接再生できないので、どの端末でも
   * 変換（HLS）を通る（変換経路の動作確認用）
   */
  hevc?: boolean;
  /**
   * 1080 / 2160 なら高解像度の確認用（iPhone の quota・メモリ、区間ループの重さを見る）。
   * 背景が止まっているとビットレートが出ないので、ノイズをかけて実際の作品に近い重さにする。
   * 未指定は 720p・crf（既存の動画の出力を変えない）
   */
  height?: HiresHeight;
}

export type HiresHeight = 1080 | 2160;

/** 高解像度の確認用の大きさ・時刻表示の大きさ・ビットレート */
const HIRES: Record<HiresHeight, { w: number; overlay: string; bitrate: string }> = {
  1080: { w: 1920, overlay: '480x270', bitrate: '8M' },
  2160: { w: 3840, overlay: '960x540', bitrate: '25M' }
};

export const DUAL_AUDIO_TITLES = ['声あり', '声なし'] as const;

const SAMPLE_RATE = 44100;

/** ミリ秒 → ffmpeg の秒表記（小数 3 桁） */
function seconds(ms: number): string {
  return (ms / 1000).toFixed(3);
}

/** seed から決まる音源の入力指定（lavfi 2 本: 和音 + ノイズ）。どちらも長さ指定付き */
function audioSources(seed: string, durationMs: number): string[] {
  const random = createRandom(`${seed}:audio`);
  const freqs = [0, 1, 2].map(() => randomInt(random, 180, 1400));
  const noiseSeed = randomInt(random, 1, 2_000_000_000);
  const lfo = (randomInt(random, 2, 9) / 10).toFixed(1);
  const d = seconds(durationMs);
  const tone = freqs.map((f, i) => `${(0.2 - i * 0.04).toFixed(2)}*sin(2*PI*${f}*t)`).join('+');
  // 振幅をゆっくり揺らして時間方向にも変化を付ける
  const expr = `(${tone})*(0.6+0.4*sin(2*PI*${lfo}*t))`;
  return [
    '-f',
    'lavfi',
    '-i',
    `aevalsrc=${expr}:s=${SAMPLE_RATE}:d=${d}`,
    '-f',
    'lavfi',
    '-i',
    `anoisesrc=color=pink:amplitude=0.05:seed=${noiseSeed}:sample_rate=${SAMPLE_RATE}:d=${d}`
  ];
}

/** 和音 + ノイズを 1 本に混ぜるフィルタ（入力番号 a, b → ラベル out） */
function mixFilter(a: number, b: number, channels: 1 | 2, out: string): string {
  const layout = channels === 1 ? 'mono' : 'stereo';
  return `[${a}:a][${b}:a]amix=inputs=2:duration=longest:normalize=0,aformat=channel_layouts=${layout}[${out}]`;
}

export function buildAudioArgs(input: AudioArgsInput): string[] {
  const { outPath, durationMs, seed, channels, bitrateKbps, tags } = input;
  const args = ['-y', '-hide_banner', '-loglevel', 'error', ...audioSources(seed, durationMs)];
  args.push('-filter_complex', mixFilter(0, 1, channels, 'a'), '-map', '[a]');
  args.push('-t', seconds(durationMs), '-c:a', 'libmp3lame', '-b:a', `${bitrateKbps}k`);
  args.push('-metadata', `title=${tags.title}`);
  args.push('-metadata', `album=${tags.album}`);
  args.push('-metadata', `track=${tags.track}`);
  if (tags.artist) args.push('-metadata', `artist=${tags.artist}`);
  args.push('-id3v2_version', '3', outPath);
  return args;
}

export function buildVideoArgs(input: VideoArgsInput): string[] {
  const { outPath, durationMs, backgroundPng, seed, dualAudio, hevc = false, height } = input;
  const hires = height ? HIRES[height] : null;
  const d = seconds(durationMs);
  const args = ['-y', '-hide_banner', '-loglevel', 'error'];
  // 0: 背景 PNG、1: 時刻を見せる小窓
  args.push('-loop', '1', '-framerate', '30', '-t', d, '-i', backgroundPng);
  const overlaySize = hires?.overlay ?? '320x180';
  args.push('-f', 'lavfi', '-i', `testsrc2=size=${overlaySize}:rate=30:duration=${d}`);
  // 2〜: 音声。dualAudio なら 2 組（2,3 と 4,5）
  const variants = dualAudio ? 2 : 1;
  // 時刻表示は解像度に合わせて拡大し、余白も比例させる（720p は 24px）
  const [w, h, margin] = hires && height ? [hires.w, height, height / 30] : [1280, 720, 24];
  const filters = [
    `[0:v]scale=${w}:${h},setsar=1[bg]`,
    `[bg][1:v]overlay=W-w-${margin}:H-h-${margin}${hires ? ',noise=alls=12:allf=t' : ''},format=yuv420p[v]`
  ];
  for (let i = 0; i < variants; i++) {
    args.push(...audioSources(`${seed}:v${i}`, durationMs));
    filters.push(mixFilter(2 + i * 2, 3 + i * 2, 2, `a${i}`));
  }
  args.push('-filter_complex', filters.join(';'), '-map', '[v]');
  for (let i = 0; i < variants; i++) args.push('-map', `[a${i}]`);
  args.push('-t', d, '-r', '30');
  if (hevc) {
    args.push('-c:v', 'libx265', '-preset', 'veryfast', '-crf', '30', '-pix_fmt', 'yuv420p');
    args.push('-tag:v', 'hvc1', '-x265-params', 'log-level=error');
    args.push('-c:a', 'libopus', '-b:a', '96k');
  } else if (hires) {
    const r = hires.bitrate;
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-b:v', r, '-maxrate', r, '-bufsize', r);
    args.push('-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k');
  } else {
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-pix_fmt', 'yuv420p');
    args.push('-c:a', 'aac', '-b:a', '96k');
  }
  if (dualAudio) {
    DUAL_AUDIO_TITLES.forEach((title, i) => {
      args.push(`-metadata:s:a:${i}`, `handler_name=${title}`);
    });
    args.push('-disposition:a:0', 'default', '-disposition:a:1', '0');
  }
  // faststart は mp4 だけのオプション
  if (!hevc) args.push('-movflags', '+faststart');
  args.push(outPath);
  return args;
}
