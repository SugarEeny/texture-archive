/**
 * psd レイヤーの抽出パイプライン（手順7b・手順7cで bbox 化/async 化・サムネの
 * 作業縮尺分離）。`psdLayerModel.ts`（木・id・マスクのレシピ）と
 * `psdLayerExtract.ts`（1レイヤー分の decode・マスク焼き込み・縮小）を組み合わせて、
 * bbox 単位の合成器入力の木（`CompositorNode[]`、`psdLayerCompositor.ts`）を作り、
 * 保存時の状態の自前合成 S・統合画像 PS（同縮尺）を計算する。**保存は手順8の担当**
 * なので、ここではすべてメモリ上の結果として返す（PNG エンコードまでは行うが、
 * ファイルには書かない）。
 *
 * 1レイヤーごとの decode は `psdLayerExtract.ts` 側で行い、使い終わった画素への
 * 参照は都度切る（同ファイルの JSDoc 参照）。合成（`compositeLayerTree`）は async で、
 * 葉を1枚合成するごとにイベントループへ制御を返す（`psdLayerCompositor.ts` の JSDoc 参照）。
 *
 * ## サムネイルは別の作業縮尺で作る（手順7c-2）
 * 手順7c-1の実測で、ピーク RSS（実物 LingSha.psd で約4.1GB）の主因が
 * 「メインの縮小後ラスタ（straight のまま、サムネ用に保持）」と「合成用の事前乗算
 * Float32（4倍のバイト数）」を**全レイヤー分同時に**持っていたことだと判明した
 * （段階ごとの `process.memoryUsage()` 実測。合成のやり直し自体は影響が小さかった）。
 * このため、各葉について decode 直後にメインの straight から**さらに小さい
 * `THUMB_WORK_LONG_EDGE`（256px）の作業縮尺**へ縮小したものだけをサムネイル用に
 * 保持し、メインの straight はレイヤー PNG を作ったら参照を残さない
 * （ネイティブ解像度へは戻らない — 既に縮小済みの小さいバッファをさらに縮めるだけ）。
 * グループのサムネイルも、この作業縮尺のキャンバス（メインの64分の1程度の画素数）で
 * 合成する（メインキャンバスサイズでの再合成をやめた）。
 * **グループのサムネイルはグループ自身のマスクを無視する**（プレビュー用の近似。
 * マスクを正しく反映するには作業縮尺のマスクをもう1系統作る必要があり、費用対効果が
 * 低いと判断した。葉自身のマスクは decode 時に alpha へ焼き込み済みなので、
 * 作業縮尺へ縮小してもそのまま反映される）
 *
 * ## 残っているメモリ課題（手順7c-3後も未解消。実測 LingSha.psd ピーク RSS 約2.05GB）
 * 手順7c-3で葉を straight 8bit のまま持つようにした結果（`psdLayerCompositor.ts`
 * クラス冒頭 JSDoc 参照）、S の合成に全レイヤー分同時に必要なメモリは
 * 事前乗算 Float32（約1.5GB）から straight（約386MB、4分の1）へ減った。
 * それでも `compositeLayerTree` が木全体を1回のパスで合成する設計自体は変わって
 * いないため、合成中の一時バッファ（孤立グループの作業バッファ等）を含めた
 * ピーク RSS は約2.05GB に留まる（目安の1.5GB未達）。これを完全に無くすには
 * 「1レイヤーずつ decode → 合成 → 解放」のように逐次化（ストリーミング合成）する
 * 必要があるが、走査方式そのものの作り直しは行わない方針（手順7c-3で確認済み）。
 * 合成完了後は `compositorTree` への参照を明示的に切っており（下記
 * `extractPsdLayers` 参照）、完了後の常駐メモリ（同時実行時の余力）は改善している
 */
import fs from 'fs/promises';
import sharp from 'sharp';
import type { Layer } from 'ag-psd';
import { readPsd } from './agPsd';
import {
  checkPsdHeaderForRendering,
  decodePsdComposite,
  type DecodePsdCompositeOptions
} from './psdComposite';
import { buildPsdLayerModel, type PsdModelNode } from './psdLayerModel';
import { compositeLayerTree, type CompositorNode } from './psdLayerCompositor';
import { unpremultiplyInPlace } from './psdPixelOps';
import {
  computePageScale,
  scaleBoundary,
  extractLeafRaster,
  extractGroupMaskRegion,
  toStraightRegion,
  resizeStraightRgba,
  THUMB_WORK_LONG_EDGE,
  type ExtractedLeafRaster,
  type ExtractedMaskRegion
} from './psdLayerExtract';
import { buildThumbSprite, type ThumbSpriteSource } from './psdLayerSprite';

export interface ExtractedLayerPng {
  id: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** straight RGBA、PNG エンコード済み（マスクがあれば alpha に焼き込み済み） */
  png: Buffer;
}

export interface ExtractedGroupMaskPng {
  id: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** bbox の外側での値（0..1、density 適用済み） */
  outsideValue: number;
  /** グレースケール（1ch）PNG。`width`/`height` が 0（保存範囲が無い・decode 失敗）
   * の場合は画素が無いので null（`outsideValue` だけで一様に扱う） */
  png: Buffer | null;
}

export interface PsdLayerExtraction {
  /** 縮小後のキャンバスサイズ（長辺は `psdLayerExtract.ts` の `EXTRACT_LONG_EDGE`） */
  width: number;
  height: number;
  /** 上からの先行順の id を持つ木（`psdLayerModel.ts`。sourceLayer の画素はすべて解放済み） */
  nodes: PsdModelNode[];
  /** renderable なノードだけ（id をキーに引けるよう配列のまま。個数は少ないため Map化は呼び出し側で） */
  layers: ExtractedLayerPng[];
  /** 保存時の状態の自前合成（S）。straight RGBA、PNG エンコード済み */
  saved: Buffer;
  /** psd 内の統合画像（PS）を S と同じ縮尺にしたもの。straight RGBA、PNG エンコード済み */
  merged: Buffer;
  /** サムネイル一覧（48pxセルのグリッド、WebP） */
  thumbs: Buffer;
  /** `thumbs` の列数（DTO の `thumbs:{columns}` と対応） */
  thumbsColumns: number;
  /** マスクを持つグループだけ（手順8が保存し、合成のやり直しで再構築する） */
  groupMasks: ExtractedGroupMaskPng[];
}

/** グループのマスク（`ExtractedMaskRegion.values`、単チャンネル 0..255）をグレースケール
 * PNG にする。画素が無い（width/height=0）場合は呼ばない */
async function encodeGroupMaskPng(mask: ExtractedMaskRegion): Promise<Buffer> {
  return sharp(Buffer.from(mask.values.buffer, mask.values.byteOffset, mask.values.byteLength), {
    raw: { width: mask.width, height: mask.height, channels: 1 }
  })
    // sharp は raw channels:1 だけでは PNG を RGB 化することがあるため、明示的に
    // グレースケール（b-w）空間へ変換してから PNG にする（実測で channels:3 になった）
    .toColourspace('b-w')
    .png()
    .toBuffer();
}

async function encodeStraightRgbaPng(
  data: Uint8ClampedArray | Buffer,
  width: number,
  height: number
): Promise<Buffer> {
  return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {
    raw: { width, height, channels: 4 }
  })
    .png()
    .toBuffer();
}

/** 事前乗算 Float32（compositeLayerTree の戻り値）を straight 8bit RGBA にする（in-place で unpremultiply） */
function premultipliedFloatToStraightRgba(
  canvas: Float32Array,
  width: number,
  height: number
): Uint8ClampedArray {
  unpremultiplyInPlace(canvas);
  const straight = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < canvas.length; i++) {
    straight[i] = Math.max(0, Math.min(255, Math.round(canvas[i] * 255)));
  }
  return straight;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface TreeBuildContext {
  scale: number;
  canvasWidth: number;
  canvasHeight: number;
  /** サムネ作業縮尺（{@link THUMB_WORK_LONG_EDGE}） */
  thumbScale: number;
  thumbCanvasWidth: number;
  thumbCanvasHeight: number;
  layers: ExtractedLayerPng[];
  /** マスクを持つグループだけ積む（手順8が保存する） */
  groupMasks: ExtractedGroupMaskPng[];
  /** サムネイル用（葉は自分のサムネ作業縮尺ラスタ、グループは自分の子をサムネ作業縮尺で
   * flatten して bbox で切り抜いたもの）。id をセル番号として使う */
  thumbSources: ThumbSpriteSource[];
  /** 葉の id → サムネ作業縮尺キャンバス内での配置（グループの bbox 計算に使う） */
  thumbBoxById: Map<number, Box>;
}

interface CompositorTrees {
  /** メイン（{@link TreeBuildContext.canvasWidth} 等）縮尺の木。S の合成に使う */
  main: CompositorNode[];
  /** サムネ作業縮尺の木。グループのサムネイル合成にだけ使う（マスクは持たない） */
  thumb: CompositorNode[];
}

/** node の子孫（自分は含まない）の葉の配置を集める */
function collectDescendantLeafBoxes(
  node: PsdModelNode,
  boxById: Map<number, Box>,
  out: Box[]
): void {
  if (node.kind === 'layer') {
    const box = boxById.get(node.id);
    if (box) out.push(box);
    return;
  }
  for (const child of node.children) collectDescendantLeafBoxes(child, boxById, out);
}

/** 複数の配置を包む最小の矩形を返す（空なら null） */
function unionBoxes(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) return null;
  let minLeft = Infinity;
  let minTop = Infinity;
  let maxRight = -Infinity;
  let maxBottom = -Infinity;
  for (const b of boxes) {
    if (b.left < minLeft) minLeft = b.left;
    if (b.top < minTop) minTop = b.top;
    if (b.left + b.width > maxRight) maxRight = b.left + b.width;
    if (b.top + b.height > maxBottom) maxBottom = b.top + b.height;
  }
  return { left: minLeft, top: minTop, width: maxRight - minLeft, height: maxBottom - minTop };
}

/** キャンバス全体サイズの事前乗算バッファから `box` の範囲だけ切り抜く */
function cropPremultiplied(canvas: Float32Array, canvasWidth: number, box: Box): Float32Array {
  const out = new Float32Array(box.width * box.height * 4);
  for (let y = 0; y < box.height; y++) {
    const srcRow = (box.top + y) * canvasWidth;
    for (let x = 0; x < box.width; x++) {
      const srcIndex = (srcRow + box.left + x) * 4;
      const dstIndex = (y * box.width + x) * 4;
      out[dstIndex] = canvas[srcIndex];
      out[dstIndex + 1] = canvas[srcIndex + 1];
      out[dstIndex + 2] = canvas[srcIndex + 2];
      out[dstIndex + 3] = canvas[srcIndex + 3];
    }
  }
  return out;
}

/** レイヤー（葉）1枚ぶんの main/thumb ノードを組み立てる（decode は1回だけ。
 * サムネ用ラスタはメインの straight からさらに縮小して作る — ネイティブへは戻らない） */
async function buildLeafNodes(
  node: PsdModelNode & { kind: 'layer' },
  ctx: TreeBuildContext
): Promise<{ main: CompositorNode; thumb: CompositorNode }> {
  const base = {
    kind: 'layer' as const,
    visible: node.visible,
    opacity: node.opacity,
    blendMode: node.blendMode,
    clipping: node.clipping,
    mask: null
  };

  if (!node.renderable) {
    return { main: { ...base, raster: null }, thumb: { ...base, raster: null } };
  }

  const extracted = await extractLeafRaster(node.sourceLayer, node.maskPlan, ctx.scale);
  if (!extracted) {
    return { main: { ...base, raster: null }, thumb: { ...base, raster: null } };
  }

  const layer: Layer = node.sourceLayer;
  const nativeLeft = layer.left ?? 0;
  const nativeTop = layer.top ?? 0;
  const nativeRight = layer.right ?? nativeLeft;
  const nativeBottom = layer.bottom ?? nativeTop;
  const thumbTarget = scaleBoundary(
    nativeLeft,
    nativeTop,
    nativeRight,
    nativeBottom,
    ctx.thumbScale
  );
  const thumbStraight = await resizeStraightRgba(
    extracted.straight,
    extracted.width,
    extracted.height,
    thumbTarget.width,
    thumbTarget.height
  );

  ctx.thumbBoxById.set(node.id, thumbTarget);
  ctx.thumbSources.push({
    id: node.id,
    straight: thumbStraight,
    width: thumbTarget.width,
    height: thumbTarget.height
  });
  ctx.layers.push({
    id: node.id,
    left: extracted.left,
    top: extracted.top,
    width: extracted.width,
    height: extracted.height,
    png: await encodeExtractedPng(extracted)
  });

  // 葉は事前乗算せず straight のまま合成器に渡す（手順7c-3。psdPixelOps.ts の JSDoc 参照）
  const mainRaster = toStraightRegion(extracted);
  const thumbRaster = toStraightRegion({ ...thumbTarget, straight: thumbStraight });
  return { main: { ...base, raster: mainRaster }, thumb: { ...base, raster: thumbRaster } };
}

/**
 * モデルの木を、bbox 単位の main/thumb 2系統の `CompositorNode[]` へ変換する
 * （1レイヤーずつ decode するため、この関数は逐次 await する —
 * `Promise.all` で並列化しない）。renderable な葉は `ctx.layers`/`ctx.thumbSources`
 * に結果を積む。グループはサムネ作業縮尺の子を flatten し、子孫の葉の bbox で
 * 切り抜いたものをサムネイル源にする（子が無い・可視な葉が無いグループはサムネイルを
 * 持たない＝透明セルのまま）
 */
async function buildCompositorTrees(
  nodes: readonly PsdModelNode[],
  ctx: TreeBuildContext,
  signal: AbortSignal | undefined
): Promise<CompositorTrees> {
  const main: CompositorNode[] = [];
  const thumb: CompositorNode[] = [];
  for (const node of nodes) {
    if (node.kind === 'group') {
      const mask = node.maskPlan
        ? await extractGroupMaskRegion(node.sourceLayer, node.maskPlan, ctx.scale)
        : null;
      if (mask) {
        ctx.groupMasks.push({
          id: node.id,
          left: mask.left,
          top: mask.top,
          width: mask.width,
          height: mask.height,
          outsideValue: mask.outsideValue,
          png: mask.width > 0 && mask.height > 0 ? await encodeGroupMaskPng(mask) : null
        });
      }
      const children = await buildCompositorTrees(node.children, ctx, signal);

      const leafBoxes: Box[] = [];
      for (const child of node.children)
        collectDescendantLeafBoxes(child, ctx.thumbBoxById, leafBoxes);
      const box = unionBoxes(leafBoxes);
      if (box && box.width > 0 && box.height > 0) {
        const flattened = await compositeLayerTree(
          children.thumb,
          ctx.thumbCanvasWidth,
          ctx.thumbCanvasHeight,
          signal
        );
        const cropped = cropPremultiplied(flattened, ctx.thumbCanvasWidth, box);
        const straight = premultipliedFloatToStraightRgba(cropped, box.width, box.height);
        ctx.thumbSources.push({ id: node.id, straight, width: box.width, height: box.height });
      }

      const base = {
        visible: node.visible,
        opacity: node.opacity,
        blendMode: node.blendMode,
        clipping: node.clipping,
        isPassThrough: node.isPassThrough
      };
      main.push({ kind: 'group', ...base, mask, children: children.main });
      // サムネ木ではグループのマスクを無視する（クラス冒頭 JSDoc 参照）
      thumb.push({ kind: 'group', ...base, mask: null, children: children.thumb });
      continue;
    }

    const leafNodes = await buildLeafNodes(node, ctx);
    main.push(leafNodes.main);
    thumb.push(leafNodes.thumb);
  }
  return { main, thumb };
}

async function encodeExtractedPng(extracted: ExtractedLeafRaster): Promise<Buffer> {
  return sharp(extracted.straight, {
    raw: { width: extracted.width, height: extracted.height, channels: 4 }
  })
    .png()
    .toBuffer();
}

/** モデル全体のノード数（`children` を含めて数える。id は 0..nodeCount-1） */
function countNodes(nodes: readonly PsdModelNode[]): number {
  let count = 0;
  for (const node of nodes) {
    count += 1;
    if (node.kind === 'group') count += countNodes(node.children);
  }
  return count;
}

/**
 * psd を読み、レイヤーの木・画素・保存時の状態の自前合成 S・統合画像 PS を
 * すべてメモリ上の結果として返す（保存は手順8）。CMYK 等の非対応フォーマットは
 * 見出しの段階（ファイル全体を読む前）で `RenderedImageError('unsupported')` になる
 */
export async function extractPsdLayers(
  absPath: string,
  limits?: DecodePsdCompositeOptions,
  signal?: AbortSignal
): Promise<PsdLayerExtraction> {
  await checkPsdHeaderForRendering(absPath, limits);

  const buffer = await fs.readFile(absPath);
  const psd = readPsd(buffer, {
    useRawData: true,
    skipThumbnail: true,
    useImageData: true,
    totalMemoryLimit: (limits?.maxPixels ?? 120_000_000) * 8
  });
  const model = buildPsdLayerModel(psd);

  const scale = computePageScale(psd.width, psd.height);
  const canvas = scaleBoundary(0, 0, psd.width, psd.height, scale);
  const thumbScale = computePageScale(psd.width, psd.height, THUMB_WORK_LONG_EDGE);
  const thumbCanvas = scaleBoundary(0, 0, psd.width, psd.height, thumbScale);
  const ctx: TreeBuildContext = {
    scale,
    canvasWidth: canvas.width,
    canvasHeight: canvas.height,
    thumbScale,
    thumbCanvasWidth: thumbCanvas.width,
    thumbCanvasHeight: thumbCanvas.height,
    layers: [],
    groupMasks: [],
    thumbSources: [],
    thumbBoxById: new Map()
  };

  // 葉の事前乗算 Float32 ラスタ（全レイヤー分、LingSha.psd 実測で約1.5GB）は
  // S の合成にしか使わない。合成後は参照を切る（`let` + null 代入）— 関数の
  // 残り処理（PS の計算・サムネスプライト生成）の間ずっと生き続けさせない
  // （手順7c-2実測: const のままだと関数が return するまで GC 対象にならない）。
  // サムネ作業縮尺の木（`.thumb`）はグループのサムネ合成に使い終わっているため、
  // ここでは分割代入で受け取らずそのまま破棄する
  let compositorTree: CompositorNode[] | null = (
    await buildCompositorTrees(model.nodes, ctx, signal)
  ).main;
  const savedCanvas = await compositeLayerTree(compositorTree, canvas.width, canvas.height, signal);
  compositorTree = null;
  const savedStraight = premultipliedFloatToStraightRgba(savedCanvas, canvas.width, canvas.height);
  const saved = await encodeStraightRgbaPng(savedStraight, canvas.width, canvas.height);

  const mergedNative = await decodePsdComposite(absPath, limits);
  const mergedResized = await resizeStraightRgba(
    mergedNative.data,
    mergedNative.width,
    mergedNative.height,
    canvas.width,
    canvas.height
  );
  const merged = await encodeStraightRgbaPng(mergedResized, canvas.width, canvas.height);

  const nodeCount = countNodes(model.nodes);
  const { webp: thumbs, columns: thumbsColumns } = await buildThumbSprite(
    nodeCount,
    ctx.thumbSources
  );

  return {
    width: canvas.width,
    height: canvas.height,
    nodes: model.nodes,
    layers: ctx.layers,
    saved,
    merged,
    thumbs,
    thumbsColumns,
    groupMasks: ctx.groupMasks
  };
}
