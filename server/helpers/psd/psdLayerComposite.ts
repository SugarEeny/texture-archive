/**
 * 表示切り替え後の再合成 T を作る（手順8b）。`getPsdLayerComposite(absPath, flips, {signal})`
 * は、保存時の木（内部モデル、`psdLayerModelCache.ts`）に `flips`（可視状態を反転させる
 * ノード id の集合）を適用して合成し、差分転写 `out = clamp(PS + T − S)` で
 * Photoshop 自身の統合画像 PS の精度を保ったまま「反転による変化分」だけを重ねた
 * WebP を返す（クラス冒頭の設計意図は下記「差分転写」参照）。
 *
 * **反転が空の要求はここでは受けない**（呼び出し側 = 手順9のルートが統合画像 PS を
 * そのまま返す設計のため）。空集合が渡されたら {@link PsdLayerFlipError} を投げる
 *
 * ## 差分転写（`out = clamp(PS + T − S)`）
 * S・T はどちらも自前の合成器（`psdLayerCompositor.ts`）の結果で、Photoshop 自身の
 * 描画（feather・ベクターマスク・一部の描画モード等）を完全には再現していない
 * （手順6〜7の既知の制約）。そこで T をそのまま出すのではなく、
 * 「自前合成のクセ」を S と T の両方に同じように乗せた上で差し引く（T−S）ことで
 * 打ち消し、その差分（＝反転で実際に変わった量）だけを Photoshop 自身の統合画像 PS に
 * 足す。alpha チャンネルも同じ式で扱ってよい（S・PS は同じ可視状態＝保存時の状態を
 * 指すため、両者の alpha は本来一致するはずで、反転で新たに現れた/消えた範囲だけ
 * ズレが乗る）
 *
 * ## キャッシュ（合成結果、鍵は `stampDir|<正規形の反転符号化>`）
 * 内部モデル（`psdLayerModelCache.ts`）とは別に、**合成済み WebP そのもの**も LRU で
 * 持つ（同じ `f` への再要求は合成をやり直さない）。鍵にスタンプ（`stampDir`）を含むため
 * ファイルが変われば自動的に無効化される
 */
import sharp from 'sharp';
import { resolveRenderedStamp } from '../renderedImage/renderedImageStore';
import { withRenderSemaphore } from '../renderedImage/renderSemaphore';
import { encodeLayerFlips } from './layerFlips';
import { getPsdLayerTree, type PersistedLayers, type PersistedNode } from './psdLayerStore';
import { getInternalModel, type ModelNode } from './psdLayerModelCache';
import { compositeLayerTree, type CompositorNode } from './psdLayerCompositor';
import { applyDifferentialTransfer, unpremultiplyInPlace } from './psdPixelOps';

export type PsdLayerFlipErrorReason = 'empty' | 'unknown-id';

/** 反転集合が不正（呼び出し側=手順9のルートが 400 にする専用のエラー） */
export class PsdLayerFlipError extends Error {
  constructor(
    readonly reason: PsdLayerFlipErrorReason,
    message: string
  ) {
    super(message);
    this.name = 'PsdLayerFlipError';
  }
}

/** 合成結果（WebP）の LRU 上限（件数）。おおよそ24件程度 */
export const COMPOSITE_CACHE_MAX_ENTRIES = 24;
/** 合成結果（WebP）の LRU 上限（バイト数、合計）。2048px 級ページの WebP は
 * 数百KB〜数MB程度が普通のため、24件を大きく超えない値にしている */
export const COMPOSITE_CACHE_MAX_BYTES = 64 * 1024 * 1024;

const cache = new Map<string, Buffer>();
let totalBytes = 0;

function cacheEvictIfNeeded(): void {
  while (
    cache.size > 0 &&
    (cache.size > COMPOSITE_CACHE_MAX_ENTRIES || totalBytes > COMPOSITE_CACHE_MAX_BYTES)
  ) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    const entry = cache.get(oldestKey);
    if (entry) totalBytes -= entry.byteLength;
    cache.delete(oldestKey);
  }
}

function cacheGet(key: string): Buffer | null {
  const entry = cache.get(key);
  if (!entry) return null;
  cache.delete(key);
  cache.set(key, entry); // LRU: touch して最新扱いにする
  return entry;
}

function cacheSet(key: string, buffer: Buffer): void {
  cache.delete(key);
  cache.set(key, buffer);
  totalBytes += buffer.byteLength;
  cacheEvictIfNeeded();
}

function collectIds(nodes: readonly PersistedNode[], out: Set<number>): void {
  for (const node of nodes) {
    out.add(node.id);
    if (node.kind === 'group') collectIds(node.children, out);
  }
}

/** `flips` に含まれる id で、保存済みの木に visible を反転させて適用した新しい木を返す
 * （内部モデルを書き換えない — 同じ `InternalModel` が他の `flips` からも参照されるため）。
 * `renderable:false`（調整レイヤー等）は反転しても可視状態を変えない */
function applyFlips(nodes: readonly ModelNode[], flips: ReadonlySet<number>): ModelNode[] {
  return nodes.map((node) => {
    const visible = flips.has(node.id) && node.renderable ? !node.visible : node.visible;
    if (node.kind === 'group') {
      return { ...node, visible, children: applyFlips(node.children, flips) };
    }
    return { ...node, visible };
  });
}

function fracToStraightBytes(frac: Float32Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(frac.length);
  for (let i = 0; i < frac.length; i++) out[i] = Math.round(frac[i] * 255);
  return out;
}

async function encodeStraightRgbaWebp(
  data: Uint8ClampedArray,
  width: number,
  height: number
): Promise<Buffer> {
  return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {
    raw: { width, height, channels: 4 }
  })
    .webp()
    .toBuffer();
}

export interface GetPsdLayerCompositeOptions {
  signal?: AbortSignal;
}

/**
 * 表示切り替え後の再合成 T を、差分転写して WebP で返す。手順:
 * 1. 内部モデル（`layers.json` 由来の木 + 各葉の straight 画素 + S/PS の生画素）を得る
 * 2. `flips` を適用した木を合成して T を作る（長辺2048、内部モデルと同縮尺）
 * 3. `out = clamp(PS + T − S)` の差分転写
 * 4. WebP にエンコードして返す（合成結果は LRU に載せる）
 *
 * `flips` が空、または `flips` に木に存在しない id が含まれる場合は
 * {@link PsdLayerFlipError} を投げる（呼び出し側で 400 にする）
 */
export async function getPsdLayerComposite(
  absPath: string,
  flips: ReadonlySet<number>,
  options?: GetPsdLayerCompositeOptions
): Promise<Buffer> {
  if (flips.size === 0) {
    throw new PsdLayerFlipError('empty', '反転集合が空です（呼び出し側が統合画像を返す想定）');
  }
  // 正規形（最小バイト列）で符号化することで、同じ反転集合なら Set の構築順に依らず
  // 同じキャッシュキーになる
  const encoded = encodeLayerFlips(flips);
  const { stampDir } = await resolveRenderedStamp(absPath);
  const cacheKey = `${stampDir}|${encoded}`;

  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const layers: PersistedLayers = await getPsdLayerTree(absPath, options);
  const allIds = new Set<number>();
  collectIds(layers.nodes, allIds);
  for (const id of flips) {
    if (!allIds.has(id)) {
      throw new PsdLayerFlipError('unknown-id', `モデルに存在しないレイヤー id です: ${id}`);
    }
  }

  const model = await getInternalModel(layers, options?.signal);
  const flippedNodes = applyFlips(model.nodes, flips) as CompositorNode[];

  const webp = await withRenderSemaphore(
    async () => {
      const canvas = await compositeLayerTree(
        flippedNodes,
        model.width,
        model.height,
        options?.signal
      );
      unpremultiplyInPlace(canvas); // 事前乗算 → straight の 0..1 に戻す（S/PS と同じ表現にする）
      const out = new Float32Array(canvas.length);
      applyDifferentialTransfer(out, model.mergedFrac, canvas, model.savedFrac);
      return encodeStraightRgbaWebp(fracToStraightBytes(out), model.width, model.height);
    },
    { signal: options?.signal }
  );

  cacheSet(cacheKey, webp);
  return webp;
}

/** テスト専用: 合成結果の LRU をリセットする */
export function resetPsdLayerCompositeForTest(): void {
  cache.clear();
  totalBytes = 0;
}

/** テスト専用: 合成結果の LRU の件数を返す */
export function _compositeCacheSizeForTest(): number {
  return cache.size;
}
