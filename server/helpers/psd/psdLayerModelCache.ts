/**
 * psd レイヤーの「内部モデル」（合成に使う実画素つきの木、および S/PS の生画素）を
 * メモリに載せてキャッシュする（手順8b）。`psdLayerStore.ts` が保存した
 * `layers-v<N>/` 配下のファイル（`layer-<id>.png`・`mask-<id>.png`・`saved.png`・
 * `merged.png`）を1回だけ decode し、以後は `getPsdLayerComposite`（`psdLayerComposite.ts`）
 * からの複数リクエストで使い回す。
 *
 * ## LRU は既定1件（`MODEL_CACHE_CAPACITY`）
 * 実物 LingSha.psd で内部モデル1件が約400MB（straight のまま持つ65レイヤー分。
 * `psdLayerCompositor.ts` 手順7c-3 の設計）あるため、複数ファイルぶんを同時に
 * メモリへ持たない。1ファイルを繰り返し操作する（表示を切り替える）分には
 * 1件で十分に効く
 *
 * ## `ModelNode` は `CompositorNode` の上位互換（構造的に代入可能）
 * `psdLayerCompositor.ts` の `compositeLayerTree` は `id`/`renderable` を知らない
 * （純粋な画素合成だけを担当する）。手順8b では「反転対象の id を探す」
 * 「renderable:false は反転を無視する」が要るため、`id`/`renderable` を追加した
 * `ModelNode` をここで定義する。`CompositorLayerNode`/`CompositorGroupNode` が
 * 要求するフィールドを全部含む上位互換の形にしているため、`ModelNode[]` は
 * 変換コード無しでそのまま `compositeLayerTree` に渡せる（TypeScript の構造的部分型）
 */
import { openSharp } from '../openSharp';
import type { BlendModeId } from './psdBlendModes';
import { UINT8_TO_UNIT_TABLE, type StraightRegionRaster } from './psdPixelOps';
import type { CompositorMask } from './psdLayerCompositor';
import {
  readGroupMaskPngValues,
  layerPngPath,
  groupMaskPngPath,
  savedPngPath,
  mergedPngPath,
  type PersistedLayers,
  type PersistedNode,
  type PersistedGroupMask
} from './psdLayerStore';
import { withRenderSemaphore } from '../renderedImage/renderSemaphore';

/** 内部モデルのメモリ LRU 上限（件数）。1件で ~400MB あるため既定は 1 */
export const MODEL_CACHE_CAPACITY = 1;

interface ModelNodeBase {
  id: number;
  /** false = 調整レイヤー等。反転を無視する対象の判定に使う（`applyFlips` 参照） */
  renderable: boolean;
  visible: boolean;
  opacity: number;
  blendMode: BlendModeId;
  clipping: boolean;
  mask?: CompositorMask | null;
}

export interface ModelLayerNode extends ModelNodeBase {
  kind: 'layer';
  raster: StraightRegionRaster | null;
}

export interface ModelGroupNode extends ModelNodeBase {
  kind: 'group';
  isPassThrough: boolean;
  mask: CompositorMask | null;
  children: ModelNode[];
}

export type ModelNode = ModelLayerNode | ModelGroupNode;

export interface InternalModel {
  layersDir: string;
  width: number;
  height: number;
  nodes: ModelNode[];
  /** 保存時の状態の自前合成 S。straight RGBA、0..1（差分転写に使う） */
  savedFrac: Float32Array;
  /** psd 内の統合画像 PS。straight RGBA、0..1（差分転写に使う） */
  mergedFrac: Float32Array;
}

/** straight RGBA PNG（8bit）を 0..1 の Float32 にして返す（表引き、手順7c-4 と同じ考え方） */
async function decodeStraightPngToFrac(pngPath: string): Promise<Float32Array> {
  const { data } = await openSharp(pngPath).raw().toBuffer({ resolveWithObject: true });
  const t = UINT8_TO_UNIT_TABLE;
  const frac = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) frac[i] = t[data[i]];
  return frac;
}

async function decodeLeafRaster(
  absPngPath: string,
  left: number,
  top: number
): Promise<StraightRegionRaster> {
  const { data, info } = await openSharp(absPngPath).raw().toBuffer({ resolveWithObject: true });
  return { left, top, width: info.width, height: info.height, data };
}

async function decodeGroupMask(
  persisted: PersistedGroupMask,
  absMaskPngPath: string
): Promise<CompositorMask> {
  if (!persisted.hasPixels) {
    return {
      left: persisted.left,
      top: persisted.top,
      width: 0,
      height: 0,
      values: new Uint8Array(0),
      outsideValue: persisted.outsideValue
    };
  }
  const values = await readGroupMaskPngValues(absMaskPngPath);
  return {
    left: persisted.left,
    top: persisted.top,
    width: persisted.width,
    height: persisted.height,
    values,
    outsideValue: persisted.outsideValue
  };
}

/** 独立した PNG decode はまとめて並列化する（server-performance: 相互に依存しない I/O は
 * Promise.all）。兄弟どうし、グループのマスクと子の再帰もそれぞれ独立して進む */
async function buildModelNodes(
  nodes: readonly PersistedNode[],
  layers: PersistedLayers
): Promise<ModelNode[]> {
  return Promise.all(
    nodes.map(async (node): Promise<ModelNode> => {
      const base = {
        id: node.id,
        renderable: node.renderable,
        visible: node.visible,
        opacity: node.opacity,
        blendMode: node.blendMode,
        clipping: node.clipping
      };
      if (node.kind === 'layer') {
        const raster = node.bbox
          ? await decodeLeafRaster(layerPngPath(layers, node.id), node.bbox.left, node.bbox.top)
          : null;
        return { ...base, kind: 'layer', mask: null, raster };
      }
      const [mask, children] = await Promise.all([
        node.mask
          ? decodeGroupMask(node.mask, groupMaskPngPath(layers, node.id))
          : Promise.resolve(null),
        buildModelNodes(node.children, layers)
      ]);
      return { ...base, kind: 'group', isPassThrough: node.isPassThrough, mask, children };
    })
  );
}

async function loadInternalModel(layers: PersistedLayers): Promise<InternalModel> {
  const [nodes, savedFrac, mergedFrac] = await Promise.all([
    buildModelNodes(layers.nodes, layers),
    decodeStraightPngToFrac(savedPngPath(layers)),
    decodeStraightPngToFrac(mergedPngPath(layers))
  ]);
  return {
    layersDir: layers.layersDir,
    width: layers.width,
    height: layers.height,
    nodes,
    savedFrac,
    mergedFrac
  };
}

// ── LRU（server-performance の3点セット: ①無効化=key が layersDir=スタンプ由来
//    ②上限=MODEL_CACHE_CAPACITY ③resetPsdLayerModelCacheForTest） ──────────
const cache = new Map<string, InternalModel>();

function touch(key: string, value: InternalModel): void {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > MODEL_CACHE_CAPACITY) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

/** 内部モデルを取得する。無ければ `layers-v<N>/` から decode して LRU に載せる
 * （decode は描画セマフォの中で行い、途中で二重チェックする） */
export async function getInternalModel(
  layers: PersistedLayers,
  signal?: AbortSignal
): Promise<InternalModel> {
  const cached = cache.get(layers.layersDir);
  if (cached) {
    touch(layers.layersDir, cached);
    return cached;
  }
  return withRenderSemaphore(
    async () => {
      const cachedAgain = cache.get(layers.layersDir);
      if (cachedAgain) {
        touch(layers.layersDir, cachedAgain);
        return cachedAgain;
      }
      const model = await loadInternalModel(layers);
      touch(layers.layersDir, model);
      return model;
    },
    { signal }
  );
}

/** テスト専用: LRU をリセットする */
export function resetPsdLayerModelCacheForTest(): void {
  cache.clear();
}

/** テスト専用: LRU の件数を返す */
export function _modelCacheSizeForTest(): number {
  return cache.size;
}

/** テスト専用: LRU に載っている layersDir の一覧（古い順）を返す */
export function _modelCacheKeysForTest(): string[] {
  return [...cache.keys()];
}
