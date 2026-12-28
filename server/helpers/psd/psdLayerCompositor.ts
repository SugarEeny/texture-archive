/**
 * psd レイヤーの木を合成する（手順6a: 骨格。手順6b: クリッピング・ラスタのレイヤー
 * マスクを追加。手順7c: レイヤーの外接矩形（bbox）単位に変更・async 化。
 * ベクターマスクは対象外）。
 *
 * **ラスタは呼び出し側が注入する。ファイルは読まない**（psd の decode は手順7の
 * `psdLayerExtract.ts` が担う）。この分離により、ag-psd の型・読み込みに一切依存せず
 * テストできる（`Layer.blendMode` の生文字列や `Layer.opacity` の解決、マスクの
 * defaultColor/positionRelativeToLayer/density の解決はすべて呼び出し側の責務）。
 *
 * ## bbox 単位（手順7c）
 * 葉のラスタ（`RegionRaster`、`psdPixelOps.ts`）は**キャンバス全体サイズではなく、
 * 自分の外接矩形（left/top/width/height）だけ**を持つ。実物 57MP 級のページで、
 * キャンバス全体サイズの Float32 を葉ごとに何十枚も同時に持つと数GB規模になり、
 * 1回の合成が数秒の同期ブロックになっていた（手順7b完了報告の実測）ため。
 * `blendOnto`（`psdPixelOps.ts`）は2つの `RegionRaster` の重なり範囲だけを走査する。
 * 孤立グループ・クリップ run の作業バッファも、キャンバス全体ではなく**子の bbox の和**
 * （グループ自身にマスクがあり、かつそのマスクの bbox 外側の値が 0 なら、マスクの
 * bbox とも交差を取ってさらに縮める — 範囲外はどうせ全部隠れるため）の大きさだけ
 * 確保する。**孤立グループの合成結果を外側へ合成する時と、クリップ run 全体を
 * 外側へ合成する時だけ、最終的にキャンバス全体サイズの backdrop へ書き込む**
 * （`blendOnto` が重なり範囲だけ更新するので、backdrop 自体は毎回キャンバス全体を
 * 舐めない）
 *
 * ## async 化・中断（手順7c）
 * `compositeLayerTree` は async。葉を1枚合成するごとに `setImmediate`相当で
 * イベントループへ制御を返す（1回のブロックは葉1枚分に収まる想定）。
 * `signal`（`AbortSignal`）を渡すと、次にイベントループへ返すタイミングで
 * `AbortError` を投げて打ち切る（実行中の1回の blendOnto 呼び出し自体を
 * 途中で切ることはしない — 排他の前提を壊さないため。`renderSemaphore.ts` と同じ考え方）
 *
 * ## 木の並び順（重要）
 * `children` は**下から上の順**（ag-psd の `Psd.children` / `Layer.children` と同じ並び。
 * PSD ファイル自身は下から上の順で保存されており、ag-psd はその順のまま `children` を
 * 組み立てる）。フロント向け DTO（手順3/9、「上から順」）とは逆順なので、そちら側で
 * 反転すること。合成はこの並びを昇順（index 0 → 末尾）に辿ることで、そのまま
 * 「下から積む」ペインタズアルゴリズムになる。
 *
 * ## pass through と孤立グループ
 * - **孤立グループ**（通常の blendMode を持つグループ）: 子どうしを bbox 分の
 *   透明な backdrop の上で合成してから、その結果を1枚のレイヤーとして扱い、
 *   グループ自身の blendMode・不透明度・マスクで外側の backdrop に合成する。
 * - **pass through グループ**: isolate しない。子は外側の backdrop に**直接**合成される
 *   （グループ自身の blendMode は無視される。作業バッファを持たない）。グループの
 *   不透明度・マスクは、子孫の実効値に掛け続ける形で子へ伝わる（乗算チェーン。
 *   3段以上の入れ子でも同じ再帰で正しく累積する）
 *
 * ## クリッピング（手順6b、Blend Clipped Layers as Group、既定 ON のみ実装）
 * `children` 配列内で、`clipping:false` のノード（土台）の直後に連続する
 * `clipping:true` のノード（クリップされた追随ノード）は「ひとまとまりの run」として
 * 扱う。run は次のように合成する:
 * 1. 土台を（グループならクリッピング目的で強制的に孤立合成して）1枚のラスタにする
 * 2. そのラスタを複製した local backdrop に、run 内の各追随ノードを**土台の
 *    元の alpha でクリップしてから**（追随ノードの alpha ・ 色を土台の alpha 倍する。
 *    土台の bbox 外側は alpha=0 とみなす）自身の blendMode・不透明度で順に合成する
 *    （inheritedOpacity は run 内部には掛けない — 土台単体の場合と同じく、run 全体の
 *    合成結果に対して1回だけ掛ける）
 * 3. 完成した local backdrop を、土台自身の blendMode・不透明度（× inheritedOpacity）・
 *    マスクで外側の backdrop に合成する（＝ run 全体が1枚のレイヤーであるかのように扱う）
 *
 * 配列の先頭など、直前に有効な土台が無い孤立した `clipping:true` ノードは
 * 通常ノードとして扱う（Photoshop 上でも起こり得ない配置だが、防御的にクラッシュ
 * させない）。**土台が非表示なら run 全体（追随ノードごと）を合成に含めない**
 * （逆に、run 内の個々の追随ノードの非表示はそのノードだけをスキップする）。
 *
 * ## マスク（手順6b、ラスタのレイヤーマスクのみ。ベクターマスクは対象外）
 * `CompositorMask` も bbox（left/top/width/height）を持つ。bbox の外側では
 * `outsideValue`（省略時0）を使う。事前乗算バッファの r/g/b/a 全部にマスク値を
 * 掛けるだけで適用できる（事前乗算の性質上、alpha を下げれば色も比例して下がる）。
 * defaultColor・positionRelativeToLayer・disabled・density はすべて呼び出し側が
 * 解決済みの `values`/`outsideValue` に反映されている前提（このファイルは知らない）。
 * グループのマスクも同じ仕組みで、pass through グループでは `inheritedMask` として
 * 子孫まで乗算チェーンで伝わる（inheritedOpacity と同じ扱い）
 *
 * ## 葉は straight 8bit のまま持つ（手順7c-3）
 * 葉（`CompositorLayerNode.raster`）は `StraightRegionRaster`（straight 8bit）。
 * 背景（backdrop）・グループの作業バッファは今まで通り `RegionRaster`（事前乗算
 * Float32）のまま。**ソースの型ごとに専用の関数を呼ぶ**（`psdPixelOps.ts` の
 * `blendOnto`=premultiplied ソース専用 / `blendStraightOnto`=straight ソース専用）。
 * クリップ run の**土台**だけは、他のノードが上に乗る backdrop になるため
 * 葉であっても事前乗算 `RegionRaster` へ変換する（`flattenBaseToPremultiplied`）。
 * run の**追随ノード**は葉のままなら straight を維持する（`compositeClipRun` 参照）
 */
import {
  blendOnto,
  blendStraightOnto,
  createRegionRaster,
  premultiplyRegion,
  UINT8_TO_UNIT_TABLE,
  type RegionRaster,
  type StraightRegionRaster
} from './psdPixelOps';
import type { BlendModeId } from './psdBlendModes';

export interface CompositorMask {
  left: number;
  top: number;
  width: number;
  height: number;
  /**
   * 単チャンネル 0..255（Uint8、`width*height`、bbox 内。手順7c-3で Float32(0..1)
   * から変更 — グループのマスクも 8bit で持てるため）。読むときは {@link sampleMask}
   * が 0..1 に変換する。feather（マスクの縁をぼかす）は対象外 — ag-psd は
   * `userMaskFeather` を数値として保持するだけでぼかし処理はしない
   * （実測確認済み。ぼかしを再現するにはこちら側で Gaussian blur 等を実装する
   * 必要があり、v1 では行わない）
   */
  values: Uint8Array;
  /** bbox の外側での値（0..1）。省略時 0 */
  outsideValue?: number;
}

interface CompositorNodeBase {
  /** 保存時の表示状態（Photoshop の目のアイコン）。false ならこのノード（グループなら
   * 子ごと）を合成に含めない */
  visible: boolean;
  /** レイヤー不透明度 × フィル不透明度（呼び出し側が解決済み。0..1） */
  opacity: number;
  blendMode: BlendModeId;
  /** true = `children` 配列内で自分より手前（下）にある直近の `clipping:false`
   * ノードにクリップされている */
  clipping: boolean;
  mask?: CompositorMask | null;
}

export interface CompositorLayerNode extends CompositorNodeBase {
  kind: 'layer';
  /**
   * straight RGBA 8bit（stride=4）。自分の外接矩形（bbox）だけを持つ
   * （キャンバス全体サイズではない）。`null` = 非表示相当として合成をスキップする
   * （調整レイヤー等の renderable:false。実際の色調補正は行わない）。
   * 事前乗算 Float32 ではない（手順7c-3、クラス冒頭 JSDoc 参照）
   */
  raster: StraightRegionRaster | null;
}

export interface CompositorGroupNode extends CompositorNodeBase {
  kind: 'group';
  /** true = pass through（上記 JSDoc 参照） */
  isPassThrough: boolean;
  /** 下から上の順（上記 JSDoc 参照） */
  children: readonly CompositorNode[];
}

export type CompositorNode = CompositorLayerNode | CompositorGroupNode;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

function unionBox(a: Box, b: Box): Box {
  const left = Math.min(a.left, b.left);
  const top = Math.min(a.top, b.top);
  const right = Math.max(a.left + a.width, b.left + b.width);
  const bottom = Math.max(a.top + a.height, b.top + b.height);
  return { left, top, width: right - left, height: bottom - top };
}

function intersectBox(a: Box, b: Box): Box | null {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.left + a.width, b.left + b.width);
  const bottom = Math.min(a.top + a.height, b.top + b.height);
  if (left >= right || top >= bottom) return null;
  return { left, top, width: right - left, height: bottom - top };
}

/** `nodes`（可視のものだけ）が実際に描き得る範囲の和を返す（何も無ければ null）。
 * クリッピングの有無は見ない（安全側に大きめの上限を返すだけで正しさは崩れない） */
function computeVisibleBox(nodes: readonly CompositorNode[]): Box | null {
  let box: Box | null = null;
  for (const node of nodes) {
    if (!node.visible) continue;
    const nodeBox = node.kind === 'layer' ? node.raster : computeVisibleBox(node.children);
    if (!nodeBox) continue;
    box = box ? unionBox(box, nodeBox) : nodeBox;
  }
  return box;
}

/** マスクの外側が 0 なら（＝範囲外はどうせ全部隠れるなら）bbox をマスクの範囲と交差させる。
 * 外側が 0 でない場合は交差できない（範囲外にも値があるかもしれないため） */
function shrinkBoxByMask(box: Box | null, mask: CompositorMask | null | undefined): Box | null {
  if (!box || !mask) return box;
  if ((mask.outsideValue ?? 0) !== 0) return box;
  return intersectBox(box, mask);
}

/** マスク値を 0..1 で返す（保存は 0..255 の Uint8。範囲外は `outsideValue`、既に 0..1） */
function sampleMask(mask: CompositorMask, x: number, y: number): number {
  if (x < mask.left || x >= mask.left + mask.width || y < mask.top || y >= mask.top + mask.height) {
    return mask.outsideValue ?? 0;
  }
  return UINT8_TO_UNIT_TABLE[mask.values[(y - mask.top) * mask.width + (x - mask.left)]];
}

function sampleAlpha(raster: RegionRaster, x: number, y: number): number {
  if (
    x < raster.left ||
    x >= raster.left + raster.width ||
    y < raster.top ||
    y >= raster.top + raster.height
  ) {
    return 0;
  }
  return raster.data[((y - raster.top) * raster.width + (x - raster.left)) * 4 + 3];
}

/** `raster` と同じ bbox で、r/g/b/a 全部に `mask` の値（bbox 外は `outsideValue`）を掛けた新しいラスタを返す */
function applyMaskToRasterCopy(raster: RegionRaster, mask: CompositorMask): RegionRaster {
  const out = createRegionRaster(raster.left, raster.top, raster.width, raster.height);
  for (let y = 0; y < raster.height; y++) {
    const gy = raster.top + y;
    for (let x = 0; x < raster.width; x++) {
      const gx = raster.left + x;
      const m = sampleMask(mask, gx, gy);
      const i = (y * raster.width + x) * 4;
      out.data[i] = raster.data[i] * m;
      out.data[i + 1] = raster.data[i + 1] * m;
      out.data[i + 2] = raster.data[i + 2] * m;
      out.data[i + 3] = raster.data[i + 3] * m;
    }
  }
  return out;
}

/** straight ラスタのコピーに `mask` を掛けた新しいラスタを返す。straight は r/g/b が
 * alpha と独立なので、premultiplied 版と違い **alpha だけ**を掛ける（r/g/b は変えない） */
function applyMaskToStraightRasterCopy(
  raster: StraightRegionRaster,
  mask: CompositorMask
): StraightRegionRaster {
  const out = new Uint8Array(raster.data.length);
  for (let y = 0; y < raster.height; y++) {
    const gy = raster.top + y;
    for (let x = 0; x < raster.width; x++) {
      const gx = raster.left + x;
      const m = sampleMask(mask, gx, gy);
      const i = (y * raster.width + x) * 4;
      out[i] = raster.data[i];
      out[i + 1] = raster.data[i + 1];
      out[i + 2] = raster.data[i + 2];
      out[i + 3] = Math.round(raster.data[i + 3] * m);
    }
  }
  return {
    left: raster.left,
    top: raster.top,
    width: raster.width,
    height: raster.height,
    data: out
  };
}

/** `raster` と同じ bbox で、alpha に `base`（土台）の alpha を掛けた新しいラスタを返す
 * （`base` の bbox 外は alpha=0 とみなす＝クリップは土台の元の alpha の内側だけに効く） */
function clipToBaseAlpha(raster: RegionRaster, base: RegionRaster): RegionRaster {
  const out = createRegionRaster(raster.left, raster.top, raster.width, raster.height);
  for (let y = 0; y < raster.height; y++) {
    const gy = raster.top + y;
    for (let x = 0; x < raster.width; x++) {
      const gx = raster.left + x;
      const a = sampleAlpha(base, gx, gy);
      const i = (y * raster.width + x) * 4;
      out.data[i] = raster.data[i] * a;
      out.data[i + 1] = raster.data[i + 1] * a;
      out.data[i + 2] = raster.data[i + 2] * a;
      out.data[i + 3] = raster.data[i + 3] * a;
    }
  }
  return out;
}

/** クリップ run の追随ノードが葉（straight）のときの {@link clipToBaseAlpha}。
 * 土台（`base`）は常に事前乗算 `RegionRaster`（{@link flattenBaseToPremultiplied} 参照）。
 * straight は r/g/b が alpha と独立なので、**alpha だけ**に土台の alpha を掛ける */
function clipToBaseAlphaStraight(
  raster: StraightRegionRaster,
  base: RegionRaster
): StraightRegionRaster {
  const out = new Uint8Array(raster.data.length);
  for (let y = 0; y < raster.height; y++) {
    const gy = raster.top + y;
    for (let x = 0; x < raster.width; x++) {
      const gx = raster.left + x;
      const a = sampleAlpha(base, gx, gy);
      const i = (y * raster.width + x) * 4;
      out[i] = raster.data[i];
      out[i + 1] = raster.data[i + 1];
      out[i + 2] = raster.data[i + 2];
      out[i + 3] = Math.round(raster.data[i + 3] * a);
    }
  }
  return {
    left: raster.left,
    top: raster.top,
    width: raster.width,
    height: raster.height,
    data: out
  };
}

/** a・b（どちらも無ければ null）を要素ごとに掛け合わせた、bbox の和を持つ新しいマスクを返す */
function combineMasks(a: CompositorMask | null, b: CompositorMask | null): CompositorMask | null {
  if (!a) return b;
  if (!b) return a;
  const box = unionBox(a, b);
  const values = new Uint8Array(box.width * box.height);
  for (let y = 0; y < box.height; y++) {
    const gy = box.top + y;
    for (let x = 0; x < box.width; x++) {
      const gx = box.left + x;
      values[y * box.width + x] = Math.round(sampleMask(a, gx, gy) * sampleMask(b, gx, gy) * 255);
    }
  }
  const outsideValue = (a.outsideValue ?? 0) * (b.outsideValue ?? 0);
  return { ...box, values, outsideValue };
}

function abortError(): DOMException {
  return new DOMException('cancelled', 'AbortError');
}

/** 葉を1枚合成するごとに呼ぶ。イベントループへ制御を返し、signal が中断済みなら
 * AbortError を投げる（次にイベントループへ返すタイミングでのみ中断を確かめる —
 * 実行中の1回の blendOnto 呼び出し自体を途中で切ることはしない） */
function yieldToEventLoop(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    setImmediate(() => {
      if (signal?.aborted) {
        reject(abortError());
      } else {
        resolve();
      }
    });
  });
}

/**
 * グループを1枚の事前乗算ラスタに描画する（孤立合成として flatten する。pass through
 * かどうかに関わらず常に isolate 相当として扱う — クリッピングの土台・追随ノード、
 * および通常の孤立グループのどちらからも使う）。グループ自身のマスクはここで適用する
 */
async function flattenGroupIsolated(
  node: CompositorGroupNode,
  signal: AbortSignal | undefined
): Promise<RegionRaster | null> {
  const box = shrinkBoxByMask(computeVisibleBox(node.children), node.mask);
  if (!box) return null;
  const local = createRegionRaster(box.left, box.top, box.width, box.height);
  await compositeOnto(local, node.children, 1, null, signal);
  return node.mask ? applyMaskToRasterCopy(local, node.mask) : local;
}

/**
 * クリップ run の**土台**専用。土台は他の追随ノードが上に乗る backdrop になるため、
 * 常に事前乗算 `RegionRaster` を返す（葉なら straight → premultiplied へ変換する。
 * クラス冒頭 JSDoc「葉は straight 8bit のまま持つ」参照。グループはそもそも
 * {@link flattenGroupIsolated} の結果が premultiplied なのでそのまま）
 */
async function flattenBaseToPremultiplied(
  node: CompositorNode,
  signal: AbortSignal | undefined
): Promise<RegionRaster | null> {
  if (node.kind === 'layer') {
    if (!node.raster) return null;
    const raster = node.mask ? applyMaskToStraightRasterCopy(node.raster, node.mask) : node.raster;
    return premultiplyRegion(raster);
  }
  return flattenGroupIsolated(node, signal); // グループ自身のマスクは内部で適用済み
}

/** `clipping:true` が続く区間 [start, ...) の終端（最初の非クリップ index）を返す */
function findClipRunEnd(nodes: readonly CompositorNode[], start: number): number {
  let i = start;
  while (i < nodes.length && nodes[i].clipping) i++;
  return i;
}

/**
 * 土台 `base` と、それにクリップされた `members`（下から上の順）をまとめて
 * `backdrop` へ合成する。土台が非表示、または土台に描くものが無ければ run 全体を
 * 飛ばす（クラス冒頭 JSDoc 参照）
 */
async function compositeClipRun(
  backdrop: RegionRaster,
  base: CompositorNode,
  members: readonly CompositorNode[],
  inheritedOpacity: number,
  inheritedMask: CompositorMask | null,
  signal: AbortSignal | undefined
): Promise<void> {
  if (!base.visible) return;
  const baseRaster = await flattenBaseToPremultiplied(base, signal);
  if (!baseRaster) return;

  const local = { ...baseRaster, data: Float32Array.from(baseRaster.data) };

  for (const member of members) {
    if (!member.visible) continue;
    if (member.kind === 'layer') {
      // 葉は straight のまま: 自身のマスク → クリップ（alpha だけ）→ straight ソース専用の合成
      if (!member.raster) continue;
      const masked = member.mask
        ? applyMaskToStraightRasterCopy(member.raster, member.mask)
        : member.raster;
      const clipped = clipToBaseAlphaStraight(masked, baseRaster);
      blendStraightOnto(local, clipped, member.blendMode, { opacity: member.opacity });
    } else {
      // グループは孤立合成した時点で事前乗算になっている
      const memberRaster = await flattenGroupIsolated(member, signal);
      if (!memberRaster) continue;
      const clipped = clipToBaseAlpha(memberRaster, baseRaster);
      blendOnto(local, clipped, member.blendMode, { opacity: member.opacity });
    }
    await yieldToEventLoop(signal);
  }

  const opacity = base.opacity * inheritedOpacity;
  const finalRaster = inheritedMask ? applyMaskToRasterCopy(local, inheritedMask) : local;
  blendOnto(backdrop, finalRaster, base.blendMode, { opacity });
  await yieldToEventLoop(signal);
}

/** クリップの土台にならない・クリップもされていない、通常の1ノードを合成する */
async function compositeSingleNormal(
  backdrop: RegionRaster,
  node: CompositorNode,
  inheritedOpacity: number,
  inheritedMask: CompositorMask | null,
  signal: AbortSignal | undefined
): Promise<void> {
  if (!node.visible) return;
  const opacity = node.opacity * inheritedOpacity;

  if (node.kind === 'layer') {
    if (!node.raster) return;
    // 葉自身のマスクは decode 時に alpha へ焼き込み済み（node.mask は常に null）なので、
    // ここでは inheritedMask だけ考慮すればよい（straight のまま、alpha だけに掛ける）
    const combinedMask = node.mask ? combineMasks(inheritedMask, node.mask) : inheritedMask;
    const raster = combinedMask
      ? applyMaskToStraightRasterCopy(node.raster, combinedMask)
      : node.raster;
    blendStraightOnto(backdrop, raster, node.blendMode, { opacity });
    await yieldToEventLoop(signal);
    return;
  }

  if (node.children.length === 0) return;

  if (node.isPassThrough) {
    // isolate しない: 子を同じ backdrop へ直接、不透明度・マスクを継承させて積む
    const combinedMask = node.mask ? combineMasks(inheritedMask, node.mask) : inheritedMask;
    await compositeOnto(backdrop, node.children, opacity, combinedMask, signal);
    return;
  }

  // 孤立グループ: bbox 分の透明な backdrop で子どうしを合成し、1枚のレイヤーとして外側へ合成する
  const flattened = await flattenGroupIsolated(node, signal);
  if (!flattened) return;
  const raster = inheritedMask ? applyMaskToRasterCopy(flattened, inheritedMask) : flattened;
  blendOnto(backdrop, raster, node.blendMode, { opacity });
  await yieldToEventLoop(signal);
}

/** `backdrop` へ `nodes` を下から積む（`children` の並び順どおり昇順に辿る） */
async function compositeOnto(
  backdrop: RegionRaster,
  nodes: readonly CompositorNode[],
  inheritedOpacity: number,
  inheritedMask: CompositorMask | null,
  signal: AbortSignal | undefined
): Promise<void> {
  let i = 0;
  while (i < nodes.length) {
    const node = nodes[i];

    if (node.clipping) {
      // 直前に有効な土台が無い孤立クリップ（配列の先頭等）。通常ノードとして扱う
      await compositeSingleNormal(backdrop, node, inheritedOpacity, inheritedMask, signal);
      i++;
      continue;
    }

    const runEnd = findClipRunEnd(nodes, i + 1);
    if (runEnd === i + 1) {
      await compositeSingleNormal(backdrop, node, inheritedOpacity, inheritedMask, signal);
      i++;
      continue;
    }

    await compositeClipRun(
      backdrop,
      node,
      nodes.slice(i + 1, runEnd),
      inheritedOpacity,
      inheritedMask,
      signal
    );
    i = runEnd;
  }
}

/**
 * レイヤーの木を合成し、事前乗算 RGBA Float32Array（`width*height*4`、キャンバス
 * 全体サイズ）を返す。`nodes` の並び順は上記 JSDoc（下から上の順）を参照。
 * 葉を1枚合成するごとにイベントループへ制御を返す（クラス冒頭 JSDoc 参照）。
 * `signal` が中断されると `AbortError` を投げる
 */
export async function compositeLayerTree(
  nodes: readonly CompositorNode[],
  width: number,
  height: number,
  signal?: AbortSignal
): Promise<Float32Array> {
  const canvas = createRegionRaster(0, 0, width, height);
  await compositeOnto(canvas, nodes, 1, null, signal);
  return canvas.data;
}
