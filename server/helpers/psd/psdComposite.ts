// psd（Adobe Photoshop）の統合（マージ済み）画像を RGBA8 で読み出す。
// レイヤーやサムネイルは読まない（第2段の psdLayers.ts がレイヤー読み込みを担う）。
//
// 画素数・ファイルサイズの上限検査は、見出し 26B（signature/version/channels/height/width/
// depth/colorMode）だけを読んだ時点で行い、超過している場合はファイル全体を読まずに失敗する。
import fs from 'fs/promises';
import type { FileHandle } from 'fs/promises';
import type { Psd, PixelArray } from 'ag-psd';
import { readPsd } from './agPsd';
import { RenderedImageError } from '../renderedImage/renderedImageError';
import { logger } from '../logger';

const MODULE = 'psdComposite';

const PSD_HEADER_LENGTH = 26;
const PSD_SIGNATURE = Buffer.from('8BPS', 'ascii');

/** 画素数上限の既定値（120,000,000px = 約120MP） */
export const DEFAULT_MAX_PSD_PIXELS = 120_000_000;
/** ファイルサイズ上限の既定値（1GiB） */
export const DEFAULT_MAX_PSD_FILE_BYTES = 1024 * 1024 * 1024;

/**
 * ag-psd が合成画像として読める（≒サポートしている）カラーモード。
 * Bitmap(0) / Grayscale(1) / Indexed(2) / RGB(3) のみ。
 * CMYK(4) は ag-psd の `readPsd` 自身がトップレベルの検査で例外にする
 * （`supportedColorModes` に含まれない）。Multichannel(7) / Duotone(8) / Lab(9) も同様に
 * 非対応。ここで事前に弾くことで、非対応フォーマットのファイル全体を読まずに済む
 */
const SUPPORTED_COLOR_MODES = new Set([0, 1, 2, 3]);

export interface PsdHeader {
  version: 1 | 2;
  channels: number;
  height: number;
  width: number;
  /** ビット深度（bitsPerChannel）。1/8/16/32 のいずれか */
  depth: number;
  colorMode: number;
}

export interface DecodePsdCompositeOptions {
  /** 画素数上限（既定 {@link DEFAULT_MAX_PSD_PIXELS}） */
  maxPixels?: number;
  /** ファイルサイズ上限（既定 {@link DEFAULT_MAX_PSD_FILE_BYTES}） */
  maxFileBytes?: number;
}

export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

async function readExactly(handle: FileHandle, length: number, position: number): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await handle.read(buffer, 0, length, position);
  if (bytesRead < length) {
    throw new RenderedImageError('corrupt', 'psd の見出しが途中で切れています');
  }
  return buffer;
}

/** psd 先頭 26B（signature/version/channels/height/width/depth/colorMode）だけを読む */
export async function readPsdHeader(absPath: string): Promise<PsdHeader> {
  let handle: FileHandle | undefined;
  try {
    handle = await fs.open(absPath, 'r');
    const header = await readExactly(handle, PSD_HEADER_LENGTH, 0);
    if (!header.subarray(0, 4).equals(PSD_SIGNATURE)) {
      throw new RenderedImageError('corrupt', 'psd の先頭シグネチャ（8BPS）が不正です');
    }
    const version = header.readUInt16BE(4);
    if (version !== 1 && version !== 2) {
      throw new RenderedImageError('corrupt', 'psd のバージョンが不正です');
    }
    return {
      version,
      channels: header.readUInt16BE(12),
      height: header.readUInt32BE(14),
      width: header.readUInt32BE(18),
      depth: header.readUInt16BE(22),
      colorMode: header.readUInt16BE(24)
    };
  } finally {
    await handle?.close();
  }
}

/**
 * 合成画像のピクセル配列を RGBA8（Uint8ClampedArray）へ変換する。
 * ag-psd は 8bit の場合そのまま Uint8ClampedArray/Uint8Array、16bit の場合は
 * 0-65535 の Uint16Array を返す（`docs` の実測どおり、Photoshop 独自の 15bit スケールではない）。
 */
export function to8bitRgba(data: PixelArray): Uint8ClampedArray {
  if (data instanceof Uint8ClampedArray) return data;
  if (data instanceof Uint8Array) return new Uint8ClampedArray(data);
  if (data instanceof Uint16Array) {
    const out = new Uint8ClampedArray(data.length);
    for (let i = 0; i < data.length; i++) {
      out[i] = data[i] >> 8;
    }
    return out;
  }
  // 32bit/チャンネル（Float32Array）は decodePsdComposite が見出しの段階で 'unsupported' として
  // 弾くため通常はここに来ない。防御的に明示エラーにする
  throw new RenderedImageError('unsupported', '32bit/チャンネルの画像は対応していません');
}

function assertSupportedFormat(header: PsdHeader): void {
  if (!SUPPORTED_COLOR_MODES.has(header.colorMode)) {
    throw new RenderedImageError(
      'unsupported',
      `対応していないカラーモードです（colorMode=${header.colorMode}）`
    );
  }
  if (header.depth === 32) {
    throw new RenderedImageError('unsupported', '32bit/チャンネルの画像は対応していません');
  }
}

/**
 * psd 見出し26Bだけを読み、ファイル全体を読む前にファイルサイズ・画素数・
 * カラーモード・ビット深度を検査する（`decodePsdComposite` が内部で使うのと同じ検査）。
 * CMYK 等の非対応カラーモードは `RenderedImageError('unsupported')`、サイズ超過は
 * `RenderedImageError('too-large')` で失敗する。レイヤーの画素抽出（手順7の
 * `psdLayerExtract.ts`）も、実際に読み込む前にこれを呼んで早期に弾く
 */
export async function checkPsdHeaderForRendering(
  absPath: string,
  limits?: DecodePsdCompositeOptions
): Promise<PsdHeader> {
  const maxPixels = limits?.maxPixels ?? DEFAULT_MAX_PSD_PIXELS;
  const maxFileBytes = limits?.maxFileBytes ?? DEFAULT_MAX_PSD_FILE_BYTES;

  const { size: fileSize } = await fs.stat(absPath);
  if (fileSize > maxFileBytes) {
    throw new RenderedImageError(
      'too-large',
      `psd のファイルサイズが上限を超えています（${fileSize} bytes）`
    );
  }

  const header = await readPsdHeader(absPath);
  const pixelCount = header.width * header.height;
  if (pixelCount > maxPixels) {
    throw new RenderedImageError(
      'too-large',
      `psd の画素数が上限を超えています（${header.width}x${header.height}）`
    );
  }
  assertSupportedFormat(header);
  return header;
}

/**
 * ag-psd は ICC プロファイル本体（画像リソース1039）を解析しない（ライブラリのビルド設定上、
 * 常にスキップされる dead code になっている）。取得できるのは `iccUntaggedProfile`
 * （リソース1041、「プロファイルを埋め込んでいない」ことを示すフラグ）のみで、これが
 * 明示的に false（≒タグ付きプロファイルが埋め込まれている）の場合だけ記録する。
 * 色変換は行わない（ユーザー決定）
 */
function logIccProfileIfTagged(absPath: string, psd: Psd): void {
  if (psd.imageResources?.iccUntaggedProfile === false) {
    logger.info(
      MODULE,
      'PSD may contain an embedded ICC profile (no color conversion is applied)',
      { absPath }
    );
  }
}

/**
 * psd の統合（マージ済み）画像を RGBA8 で読み出す。
 * レイヤー・サムネイルは読まない。見出しの画素数・ファイルサイズが上限を超える場合は
 * ファイル全体を読む前に `RenderedImageError('too-large')` で失敗する。
 */
export async function decodePsdComposite(
  absPath: string,
  limits?: DecodePsdCompositeOptions
): Promise<RgbaImage> {
  const maxPixels = limits?.maxPixels ?? DEFAULT_MAX_PSD_PIXELS;
  await checkPsdHeaderForRendering(absPath, limits);

  const buffer = await fs.readFile(absPath);
  let psd: Psd;
  try {
    psd = readPsd(buffer, {
      skipLayerImageData: true,
      skipThumbnail: true,
      useImageData: true,
      // 見出しの画素数上限より十分大きく取る（16bit は 1px あたり最大 8byte）。
      // 実際の上限は上の pixelCount 検査が担うので、ここは ag-psd 側の内部検査が
      // 誤って足を引っかけないための保険
      totalMemoryLimit: maxPixels * 8
    });
  } catch (error) {
    if (error instanceof RenderedImageError) throw error;
    throw new RenderedImageError('corrupt', `psd の読み込みに失敗しました: ${String(error)}`);
  }

  if (psd.imageResources?.versionInfo?.hasRealMergedData === false) {
    throw new RenderedImageError('no-composite', 'psd に統合画像が保存されていません');
  }
  if (!psd.imageData) {
    throw new RenderedImageError('corrupt', 'psd の統合画像を取得できませんでした');
  }

  logIccProfileIfTagged(absPath, psd);

  return {
    width: psd.imageData.width,
    height: psd.imageData.height,
    data: to8bitRgba(psd.imageData.data)
  };
}
