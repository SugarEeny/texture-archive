// psdComposite のテスト用に、ag-psd の `writePsdBuffer` で最小限の psd を合成する。
// ここでは colorMode / bitsPerChannel を指定しないので、writer は RGB(3)・8bit で書く
// （ag-psd 34 からは指定すればその形式で書けるが、33 までは RGB 8bit 固定だった。
// psdComposite.test.ts の adjacent コメント参照）。非対応カラーモードは
// `patchColorMode` で見出しバイトを直接書き換えて作る。
import { writePsdBuffer } from 'ag-psd';
import type { Psd, Layer, BlendMode } from 'ag-psd';

export interface BuildPsdBufferOptions {
  width: number;
  height: number;
  /** RGBA8 の生ピクセル配列（width*height*4）。省略時は不透明な単色で塗る */
  rgba?: Uint8ClampedArray;
  /** 統合画像が保存されているかを示す imageResources.versionInfo.hasRealMergedData */
  hasRealMergedData?: boolean;
}

function fillOpaque(width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 200;
    data[i + 1] = 100;
    data[i + 2] = 50;
    data[i + 3] = 255;
  }
  return data;
}

/** ag-psd の `writePsdBuffer` で合成 psd を作る（imageData を直接渡す） */
export function buildPsdBuffer(opts: BuildPsdBufferOptions): Buffer {
  const { width, height } = opts;
  const data = opts.rgba ?? fillOpaque(width, height);

  const psd: Psd = {
    width,
    height,
    imageData: { width, height, data }
  };
  if (opts.hasRealMergedData !== undefined) {
    psd.imageResources = {
      versionInfo: {
        hasRealMergedData: opts.hasRealMergedData,
        writerName: 'texture-archive-test',
        readerName: 'texture-archive-test',
        fileVersion: 1
      }
    };
  }

  return writePsdBuffer(psd, { generateThumbnail: false });
}

export interface LayeredPsdLayerSpec {
  name?: string;
  left: number;
  top: number;
  width: number;
  height: number;
  /** RGBA8 の生ピクセル配列（width*height*4）。省略時は不透明な単色で塗る */
  rgba?: Uint8ClampedArray;
  blendMode?: BlendMode;
  /** 0..1 */
  opacity?: number;
  clipping?: boolean;
  hidden?: boolean;
}

export interface BuildLayeredPsdBufferOptions {
  width: number;
  height: number;
  /** 下から上の順（ag-psd の並びのまま。psdLayerExtract.ts の JSDoc 参照） */
  layers: LayeredPsdLayerSpec[];
  /** 統合画像（`psd.imageData`）。省略時はキャンバス全体を不透明な単色で塗る */
  mergedRgba?: Uint8ClampedArray;
}

/**
 * 複数レイヤー（`psd.children`）を持つ psd を `writePsdBuffer` で作る。
 * 手順7c-2: psd-zoo の実物フィクスチャは原寸がすべて2048px以下で、
 * `extractPsdLayers`（`psdLayerExtract.ts` の `resizeStraightRgba`）の
 * 実縮小経路（sharp を実際に呼ぶ方）を一度も通らない。このヘルパーで
 * `width`/`height`（psd 全体のページサイズ）を2048px超にした psd を作れば、
 * その経路を統合テストで確かに踏める（`psdLayerExtractPipeline.test.ts` 参照）
 */
export function buildLayeredPsdBuffer(opts: BuildLayeredPsdBufferOptions): Buffer {
  const { width, height, layers } = opts;
  const merged = opts.mergedRgba ?? fillOpaque(width, height);

  const children: Layer[] = layers.map((spec) => ({
    name: spec.name ?? 'layer',
    left: spec.left,
    top: spec.top,
    right: spec.left + spec.width,
    bottom: spec.top + spec.height,
    blendMode: spec.blendMode,
    opacity: spec.opacity,
    clipping: spec.clipping,
    hidden: spec.hidden,
    imageData: {
      width: spec.width,
      height: spec.height,
      data: spec.rgba ?? fillOpaque(spec.width, spec.height)
    }
  }));

  const psd: Psd = {
    width,
    height,
    imageData: { width, height, data: merged },
    children
  };
  return writePsdBuffer(psd, { generateThumbnail: false });
}

/**
 * 見出しのカラーモードフィールド（オフセット24-25、BE u16）を直接書き換える。
 * ag-psd の writer は RGB(3) 固定でしか書けないため、Lab/Multichannel/Duotone/CMYK 等の
 * 非対応カラーモードのファイルを作るにはバッファを直接パッチするしかない
 * （後段のデコードはこの値だけを見出しで検査して 'unsupported' にする想定なので、
 * 実際の画素データは RGB のままでも検証には十分）。
 */
export function patchColorMode(buffer: Buffer, colorMode: number): Buffer {
  const patched = Buffer.from(buffer);
  patched.writeUInt16BE(colorMode, 24);
  return patched;
}
