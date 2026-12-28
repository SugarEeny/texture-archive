import type { CodecSupport, OutputCodec } from './decidePlayback';

/**
 * 各出力コーデックの ffmpeg エンコーダ候補（HW優先 → 末尾が SW フォールバック）。
 * VAAPI は QSV より先: 読み解きと縮小も GPU で通すのは VAAPI だけ（videoInputArgs）で、
 * Intel の GPU では両方が試し変換を通りうるため。
 */
const ENCODERS: Record<OutputCodec, readonly string[]> = {
  h264: ['h264_nvenc', 'h264_vaapi', 'h264_qsv', 'h264_videotoolbox', 'h264_amf', 'libx264'],
  hevc: ['hevc_nvenc', 'hevc_vaapi', 'hevc_qsv', 'hevc_videotoolbox', 'hevc_amf', 'libx265'],
  av1: ['av1_nvenc', 'av1_vaapi', 'av1_qsv', 'av1_amf', 'libsvtav1', 'libaom-av1']
};

const HW_FAMILIES = ['nvenc', 'qsv', 'vaapi', 'videotoolbox', 'amf'] as const;

export interface EncoderCapabilities {
  codecs: CodecSupport;
  hwAccel: string[];
}

/** ffmpeg の利用可能エンコーダ名一覧を、出力コーデック対応状況と HW アクセラレーション系統に分類する純粋関数 */
export function classifyEncoders(available: string[]): EncoderCapabilities {
  const set = new Set(available);
  const has = (codec: OutputCodec) => ENCODERS[codec].some((e) => set.has(e));
  return {
    codecs: { h264: has('h264'), hevc: has('hevc'), av1: has('av1') },
    hwAccel: HW_FAMILIES.filter((f) => available.some((e) => e.includes(f)))
  };
}

/** 指定コーデックについて、利用可能な中から HW 優先で最良のエンコーダ名を選ぶ。無ければ null */
export function selectEncoder(codec: OutputCodec, available: string[]): string | null {
  const set = new Set(available);
  return ENCODERS[codec].find((e) => set.has(e)) ?? null;
}

const isHardware = (encoder: string) => HW_FAMILIES.some((f) => encoder.includes(f));

/** 指定コーデックについて、利用可能な SW エンコーダ（GPU の変換が落ちたときのやり直し用）。無ければ null */
export function selectSoftwareEncoder(codec: OutputCodec, available: string[]): string | null {
  const set = new Set(available);
  return ENCODERS[codec].find((e) => !isHardware(e) && set.has(e)) ?? null;
}

/**
 * 候補表にある HW エンコーダのうち、ffmpeg の一覧に出ているものを返す。
 * 一覧に出ても装置が無ければ開けない（コンテナの VAAPI など）ので、使う前に試し変換で確かめる対象。
 */
export function hardwareEncoderCandidates(available: string[]): string[] {
  const candidates = new Set(Object.values(ENCODERS).flat().filter(isHardware));
  return available.filter((e) => candidates.has(e));
}

/** 目標高さに対する映像ビットレート（kbps）。height=null は原解像度相当として 1080p 扱い */
export function targetBitrateKbps(height: number | null): number {
  const h = height ?? 1080;
  if (h >= 1080) return 6000;
  if (h >= 720) return 4000;
  if (h >= 480) return 2000;
  return 1000;
}

const DEFAULT_VAAPI_DEVICE = '/dev/dri/renderD128';

const isVaapi = (encoder: string) => encoder.endsWith('_vaapi');

/**
 * `-i` の前に置く引数。VAAPI は装置を開き（`TA_VAAPI_DEVICE`、既定 /dev/dri/renderD128）、
 * 読み解きも GPU で行い、フィルターの hwupload にも同じ装置を使わせる。
 * GPU が読めない形式（AMD の mpeg4 など）は ffmpeg が CPU の読み解きへ自動で落とす。
 * VAAPI 以外は何も付けない（読み解きと縮小は CPU）。
 */
export function videoInputArgs(encoder: string): string[] {
  if (!isVaapi(encoder)) return [];
  const device = process.env.TA_VAAPI_DEVICE || DEFAULT_VAAPI_DEVICE;
  return [
    '-init_hw_device',
    `vaapi=va:${device}`,
    '-hwaccel',
    'vaapi',
    '-hwaccel_device',
    'va',
    '-hwaccel_output_format',
    'vaapi',
    '-filter_hw_device',
    'va'
  ];
}

/**
 * 映像フィルター（height=null は等倍）。VAAPI は GPU 上で縮小する。`format=nv12|vaapi,hwupload` は
 * GPU で読み解いた映像はそのまま、CPU で読み解いた映像は GPU へ渡す（どちらの経路でも通る）。
 * `scale_vaapi` の `format=nv12` で 10bit なども 8bit の圧縮へ渡せる形にそろえる。
 */
export function videoFilterArgs(encoder: string, height: number | null): string[] {
  if (isVaapi(encoder)) {
    const scale = height ? `w=-2:h=${height}:format=nv12` : 'format=nv12';
    return ['-vf', `format=nv12|vaapi,hwupload,scale_vaapi=${scale}`];
  }
  return height ? ['-vf', `scale=-2:${height}`] : [];
}

/**
 * エンコーダ名と目標高さから ffmpeg の映像エンコード引数を組み立てる（height=null は等倍）。
 * SW(libx264/265) は CRF、HW エンコーダはビットレート未指定だと低品質になるため明示する。
 */
export function buildVideoEncodeArgs(encoder: string, height: number | null): string[] {
  const args = ['-c:v', encoder, ...videoFilterArgs(encoder, height)];
  if (encoder === 'libx264' || encoder === 'libx265') {
    args.push('-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p');
  } else {
    const kbps = targetBitrateKbps(height);
    args.push(
      '-b:v',
      `${kbps}k`,
      '-maxrate',
      `${Math.round(kbps * 1.5)}k`,
      '-bufsize',
      `${kbps * 2}k`
    );
  }
  return args;
}
