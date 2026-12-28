import { execFile } from 'node:child_process';
import { ffmpeg, resolvedFfmpegPath } from './ffmpegConfig';
import {
  buildVideoEncodeArgs,
  classifyEncoders,
  hardwareEncoderCandidates,
  type EncoderCapabilities,
  videoInputArgs
} from './encoderStrategy';
import { logger } from '../logger';

/** ffmpeg 不在/取得失敗時の最小仮定（SW h264 のみ） */
const FALLBACK_CAPS: EncoderCapabilities = {
  codecs: { h264: true, hevc: false, av1: false },
  hwAccel: []
};
const FALLBACK_ENCODERS = ['libx264', 'aac'];

/** 試し変換 1 回の待ち時間の上限。HW の初期化が固まっても起動を止めない */
const TRY_ENCODE_TIMEOUT_MS = 15_000;

/** エンコーダが実際に開けるかを確かめる関数（テストで差し替える） */
export type TryEncode = (encoder: string) => Promise<boolean>;

interface CachedCapabilities {
  caps: EncoderCapabilities;
  encoders: string[];
}

let cached: CachedCapabilities | null = null;

/** テスト映像 1 フレームを指定のエンコーダで変換し、終了コード 0 なら使えるとみなす */
const tryEncodeWithFfmpeg: TryEncode = (encoder) =>
  new Promise((resolve) => {
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      ...videoInputArgs(encoder),
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=256x144:rate=10',
      '-frames:v',
      '1',
      // 本番と同じ引数で試す（VAAPI の装置の指定などが本番だけにあると、試しは通るのに本番で落ちる）
      ...buildVideoEncodeArgs(encoder, null),
      '-f',
      'null',
      '-'
    ];
    execFile(resolvedFfmpegPath ?? 'ffmpeg', args, { timeout: TRY_ENCODE_TIMEOUT_MS }, (err) =>
      resolve(!err)
    );
  });

function listEncoders(): Promise<string[] | null> {
  return new Promise((resolve) => {
    ffmpeg.getAvailableEncoders((err, encoders) => {
      resolve(err || !encoders ? null : Object.keys(encoders));
    });
  });
}

/**
 * 動画の変換に GPU と CPU のどちらを使うかを起動ログに出す。GPU が対応していない形式は異常では
 * ないので並べない。装置を指定したのに開けないときだけ、設定の誤りに気付けるよう警告する。
 */
function logTranscodingMode(usableHardware: string[]): void {
  const device = process.env.TA_VAAPI_DEVICE;
  if (device && !usableHardware.some((e) => e.endsWith('_vaapi'))) {
    logger.warn(
      'video',
      'VAAPI device is set but not usable. Check the device path and the render group ID',
      { device }
    );
  }
  if (usableHardware.length > 0) {
    logger.info('video', 'Video transcoding uses the GPU', { encoders: usableHardware });
  } else {
    logger.info('video', 'Video transcoding uses the CPU (no usable GPU encoder)');
  }
}

/** 一覧のうち HW エンコーダだけを試し変換にかけ、開けなかったものを外す */
async function dropUnusableHardware(names: string[], tryEncode: TryEncode): Promise<string[]> {
  const hardware = hardwareEncoderCandidates(names);
  const results = await Promise.all(hardware.map((e) => tryEncode(e).then(Boolean, () => false)));
  const unusable = new Set(hardware.filter((_, i) => !results[i]));
  const usableHardware = hardware.filter((e) => !unusable.has(e));
  logTranscodingMode(usableHardware);
  return names.filter((e) => !unusable.has(e));
}

/**
 * ffmpeg の利用可能エンコーダを取得して能力に分類し、結果をキャッシュする。
 * ffmpeg は装置の無い HW エンコーダも一覧に出す（コンテナの VAAPI など）ので、HW は試し変換に
 * 通ったものだけを残す。取得失敗時は h264(SW) のみと仮定する。起動時に非ブロッキングで呼ぶ想定。
 */
export async function probeVideoCapabilities(
  tryEncode: TryEncode = tryEncodeWithFfmpeg
): Promise<EncoderCapabilities> {
  if (cached) return cached.caps;
  const listed = await listEncoders();
  if (!listed) {
    logger.warn('video', 'Could not list ffmpeg encoders. Assuming software H.264 only');
    cached = { caps: FALLBACK_CAPS, encoders: FALLBACK_ENCODERS };
    return cached.caps;
  }
  const names = await dropUnusableHardware(listed, tryEncode);
  cached = { caps: classifyEncoders(names), encoders: names };
  return cached.caps;
}

/** キャッシュ済み能力を同期取得する（未プローブなら h264 のみのフォールバック） */
export function getCachedVideoCapabilities(): EncoderCapabilities {
  return cached?.caps ?? FALLBACK_CAPS;
}

/** キャッシュ済みの利用可能エンコーダ名一覧（未プローブなら最小フォールバック） */
export function getCachedEncoderNames(): string[] {
  return cached?.encoders ?? FALLBACK_ENCODERS;
}

/** テスト用: キャッシュをリセットする */
export function __resetVideoCapabilitiesCacheForTest(): void {
  cached = null;
}
