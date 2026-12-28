/**
 * psd レイヤーの保存・読み出し（手順8a）。`psdLayerExtractPipeline.ts`（1レイヤーずつ
 * decode → bbox 単位で合成する重い処理）の結果を、`resolveRenderedStamp(absPath).stampDir`
 * 配下の `layers-v<LAYERS_VERSION>/` へファイルとして保存し、以後は再抽出せずファイルから
 * 読み出す（第1段 `renderedImageStore.ts` と同じ「スタンプで無効化・二重チェック・
 * 形式起因の失敗だけ記録」の型）。合成 T・内部モデル/合成結果のメモリ LRU は手順8b。
 *
 * ## 抽出の前に必ず `getRenderedImageMaster` を通す（重要）
 * `layers-v<N>/` は第1段の `stampDir`（`<mtimeMs>-<size>-v<RENDERER_VERSION>/`）の
 * **内側**に置く。もし統合画像のマスタがまだ無い状態でここが先に `layers-v<N>/` を
 * 作ってしまうと、後から誰かが初めて `getRenderedImageMaster` を呼んだ時、
 * `writeMaster` が同名スタンプの残骸を消すために行う `fs.rm(stampDir, {recursive:true})`
 * で `layers-v<N>/` ごと消えてしまう（`stampDir` は "無ければ作る、有れば早期returnする"
 * 前提の場所ではなく、`writeMaster` 自身が rm→rename で作り切る場所のため）。
 * そこでレイヤー抽出の入口では必ず先に `getRenderedImageMaster(absPath)` を await し、
 * 統合画像マスタが（キャッシュ済みか今回作られたかに関わらず）確定した状態にしてから
 * `layers-v<N>/` を触る。マスタが既にあれば `getRenderedImageMaster` は軽い
 * 存在確認だけで即座に返る（セマフォにも入らない）ため、常時呼んでもコストは小さい。
 * ファイル自体が変われば `resolveRenderedStamp` が返す `stampDir` 自体が変わるので、
 * 古い `stampDir`（と中の `layers-v<N>/`）は第1段の `pruneStaleStamps` が丸ごと消す
 * （レイヤー側で個別に掃除する必要はない）
 *
 * ## 置き場・保存するもの
 * ```
 * <stampDir>/
 *   layers-v<N>/              … 成功時だけ作る（一時dirに書いてから rename）
 *     layers.json              木（PersistedLayers、画素は含まない）
 *     layer-<id>.png           straight RGBA（renderable かつ画素のある葉だけ）
 *     mask-<id>.png            グレースケール（マスクのあるグループのうち画素があるものだけ）
 *     thumbs.webp
 *     saved.png                保存時の状態の自前合成 S
 *     merged.png               psd 内の統合画像 PS（S と同縮尺）
 *   layers-v<N>.failed.json    … 形式起因の失敗だけ記録（`layers-v<N>/` とは別ファイル。
 *                                 抽出前の失敗でも `layers-v<N>/` を作らずに記録できる）
 * ```
 */
import fs from 'fs/promises';
import path from 'path';
import { randomBytes } from 'crypto';
import { openSharp } from '../openSharp';
import { extractPsdLayers, type PsdLayerExtraction } from './psdLayerExtractPipeline';
import type { BlendModeId } from './psdBlendModes';
import type { PsdModelNode } from './psdLayerModel';
import { resolveRenderedStamp, getRenderedImageMaster } from '../renderedImage/renderedImageStore';
import { withRenderSemaphore } from '../renderedImage/renderSemaphore';
import { RenderedImageError, type RenderedImageFailureReason } from '../renderedImage/renderedImageError';

/** レイヤー抽出の形式・保存形式を変えたら上げる（既存キャッシュを無効化する） */
export const LAYERS_VERSION = 1;

const LAYERS_JSON_NAME = 'layers.json';
const THUMBS_FILE_NAME = 'thumbs.webp';
const SAVED_FILE_NAME = 'saved.png';
const MERGED_FILE_NAME = 'merged.png';

function layerPngFileName(id: number): string {
  return `layer-${id}.png`;
}
function groupMaskPngFileName(id: number): string {
  return `mask-${id}.png`;
}
function failedFileName(): string {
  return `layers-v${LAYERS_VERSION}.failed.json`;
}
function layersDirOf(stampDir: string): string {
  return path.join(stampDir, `layers-v${LAYERS_VERSION}`);
}

export interface PersistedLeafBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PersistedGroupMask {
  left: number;
  top: number;
  width: number;
  height: number;
  /** bbox の外側での値（0..1、density 適用済み） */
  outsideValue: number;
  /** false の場合 `mask-<id>.png` は存在しない（画素が無い＝outsideValue で一様） */
  hasPixels: boolean;
}

interface PersistedNodeBase {
  id: number;
  /** NFC 正規化済み */
  name: string;
  visible: boolean;
  renderable: boolean;
  opacity: number;
  blendMode: BlendModeId;
  clipping: boolean;
}

export interface PersistedLeafNode extends PersistedNodeBase {
  kind: 'layer';
  /** renderable かつ画素がある場合だけ非null（`layer-<id>.png` が存在する） */
  bbox: PersistedLeafBox | null;
}

export interface PersistedGroupNode extends PersistedNodeBase {
  kind: 'group';
  /** true = pass through（`psdLayerModel.ts` と同じ意味） */
  isPassThrough: boolean;
  mask: PersistedGroupMask | null;
  /** 下から上の順（`psdLayerModel.ts` と同じ並び） */
  children: PersistedNode[];
}

export type PersistedNode = PersistedLeafNode | PersistedGroupNode;

export interface PersistedLayers {
  /** `layers-v<LAYERS_VERSION>/` の絶対パス（route が `layer-<id>.png` 等を組み立てるのに使う） */
  layersDir: string;
  width: number;
  height: number;
  thumbsColumns: number;
  /** 上からの先行順の id を持つ木（並びは `psdLayerModel.ts` と同じ「下から上」） */
  nodes: PersistedNode[];
}

interface LayersJson {
  width: number;
  height: number;
  thumbsColumns: number;
  nodes: PersistedNode[];
}

interface FailedJson {
  reason: RenderedImageFailureReason;
  message: string;
  failedAt: string;
}

/** `PsdModelNode[]`（内部モデル）を、画素を持たない永続化用の木に変換する */
function buildPersistedNodes(
  nodes: readonly PsdModelNode[],
  boxById: ReadonlyMap<number, PersistedLeafBox>,
  maskById: ReadonlyMap<number, PersistedGroupMask>
): PersistedNode[] {
  return nodes.map((node) => {
    const base: PersistedNodeBase = {
      id: node.id,
      name: node.name,
      visible: node.visible,
      renderable: node.renderable,
      opacity: node.opacity,
      blendMode: node.blendMode,
      clipping: node.clipping
    };
    if (node.kind === 'layer') {
      return { ...base, kind: 'layer', bbox: boxById.get(node.id) ?? null };
    }
    return {
      ...base,
      kind: 'group',
      isPassThrough: node.isPassThrough,
      mask: maskById.get(node.id) ?? null,
      children: buildPersistedNodes(node.children, boxById, maskById)
    };
  });
}

async function readExistingLayers(layersDir: string): Promise<PersistedLayers | null> {
  let json: LayersJson;
  try {
    json = JSON.parse(await fs.readFile(path.join(layersDir, LAYERS_JSON_NAME), 'utf8')) as LayersJson;
  } catch {
    return null;
  }
  return {
    layersDir,
    width: json.width,
    height: json.height,
    thumbsColumns: json.thumbsColumns,
    nodes: json.nodes
  };
}

async function readLayersFailure(stampDir: string): Promise<FailedJson | null> {
  try {
    return JSON.parse(
      await fs.readFile(path.join(stampDir, failedFileName()), 'utf8')
    ) as FailedJson;
  } catch {
    return null;
  }
}

async function writeLayersFailure(stampDir: string, error: RenderedImageError): Promise<void> {
  const payload: FailedJson = {
    reason: error.reason,
    message: error.message,
    failedAt: new Date().toISOString()
  };
  await fs.mkdir(stampDir, { recursive: true });
  const tmp = path.join(stampDir, `${failedFileName()}.tmp`);
  await fs.writeFile(tmp, JSON.stringify(payload));
  await fs.rename(tmp, path.join(stampDir, failedFileName()));
}

/** グループのマスク（グレースケール PNG）をエンコードする側（psdLayerExtractPipeline.ts）
 * と対になる読み出し関数。sharp は `.raw()` だけだと grayscale PNG も 3ch に展開するため
 * 明示的に `.toColourspace('b-w')` してから読む（実測確認済み） */
export async function readGroupMaskPngValues(pngPath: string): Promise<Uint8Array> {
  const { data } = await openSharp(pngPath).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
  return data;
}

/** 一時ディレクトリに書いてから丸ごと rename する（renderedImageStore.ts の writeMaster と同型） */
async function writeLayers(layersDir: string, extraction: PsdLayerExtraction): Promise<PersistedLayers> {
  // 二重チェック（呼び出し側がセマフォの中で行う。renderedImageStore.ts と同じ理由）
  const existing = await readExistingLayers(layersDir);
  if (existing) return existing;

  const parentDir = path.dirname(layersDir);
  await fs.mkdir(parentDir, { recursive: true });
  const tmpDir = path.join(
    parentDir,
    `.tmp-${path.basename(layersDir)}-${randomBytes(4).toString('hex')}`
  );
  await fs.mkdir(tmpDir, { recursive: true });
  try {
    const boxById = new Map<number, PersistedLeafBox>(
      extraction.layers.map((l) => [l.id, { left: l.left, top: l.top, width: l.width, height: l.height }])
    );
    const maskById = new Map<number, PersistedGroupMask>(
      extraction.groupMasks.map((m) => [
        m.id,
        { left: m.left, top: m.top, width: m.width, height: m.height, outsideValue: m.outsideValue, hasPixels: m.png !== null }
      ])
    );
    const nodes = buildPersistedNodes(extraction.nodes, boxById, maskById);

    await Promise.all([
      ...extraction.layers.map((l) => fs.writeFile(path.join(tmpDir, layerPngFileName(l.id)), l.png)),
      ...extraction.groupMasks
        .filter((m): m is typeof m & { png: Buffer } => m.png !== null)
        .map((m) => fs.writeFile(path.join(tmpDir, groupMaskPngFileName(m.id)), m.png)),
      fs.writeFile(path.join(tmpDir, THUMBS_FILE_NAME), extraction.thumbs),
      fs.writeFile(path.join(tmpDir, SAVED_FILE_NAME), extraction.saved),
      fs.writeFile(path.join(tmpDir, MERGED_FILE_NAME), extraction.merged)
    ]);
    const json: LayersJson = {
      width: extraction.width,
      height: extraction.height,
      thumbsColumns: extraction.thumbsColumns,
      nodes
    };
    await fs.writeFile(path.join(tmpDir, LAYERS_JSON_NAME), JSON.stringify(json));

    await fs.rm(layersDir, { recursive: true, force: true });
    await fs.rename(tmpDir, layersDir);
    return { layersDir, width: extraction.width, height: extraction.height, thumbsColumns: extraction.thumbsColumns, nodes };
  } catch (err) {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

// ── 同時実行制御（renderedImageStore.ts と同じ型） ──────────────────────
// 同じ layersDir への同時要求は、新たに抽出を始めず進行中の Promise を共有する。
// get→set の間に await を挟まないことで後続呼び出しが必ず拾えるようにしている
const inFlight = new Map<string, Promise<PersistedLayers>>();

async function extractAndStore(
  absPath: string,
  layersDir: string,
  signal: AbortSignal | undefined
): Promise<PersistedLayers> {
  try {
    return await withRenderSemaphore(
      async () => {
        // 二重チェック: 呼び出し元の readExistingLayers（null）→ inFlight.get の間に
        // 先行呼び出しが完了して inFlight から自分を消すことがある窓を拾う
        // （renderedImageStore.ts の renderAndStore と同じ理由）
        const existing = await readExistingLayers(layersDir);
        if (existing) return existing;
        const extraction = await extractPsdLayers(absPath, undefined, signal);
        return writeLayers(layersDir, extraction);
      },
      { signal }
    );
  } catch (error) {
    if (error instanceof RenderedImageError) {
      await writeLayersFailure(path.dirname(layersDir), error);
    }
    throw error;
  }
}

export interface PsdLayerStoreOptions {
  signal?: AbortSignal;
}

/**
 * `layers-v<LAYERS_VERSION>/` が無ければ抽出して保存し、あればファイルから読み出す。
 * 抽出前に必ず `getRenderedImageMaster` を通す（クラス冒頭 JSDoc 参照）。
 * 形式起因の失敗（`RenderedImageError`）は記録済みなら再抽出せず即座に同じ失敗を返す
 */
async function ensureLayers(absPath: string, signal: AbortSignal | undefined): Promise<PersistedLayers> {
  await getRenderedImageMaster(absPath);

  const { stampDir } = await resolveRenderedStamp(absPath);
  const layersDir = layersDirOf(stampDir);

  const existing = await readExistingLayers(layersDir);
  if (existing) return existing;

  const failure = await readLayersFailure(stampDir);
  if (failure) {
    throw new RenderedImageError(failure.reason, failure.message);
  }

  const pending = inFlight.get(layersDir);
  if (pending) return pending;
  const task = extractAndStore(absPath, layersDir, signal).finally(() => {
    inFlight.delete(layersDir);
  });
  inFlight.set(layersDir, task);
  return task;
}

/** 手順9のルートが使う: レイヤーの木（DTO のもとになる、画素を含まない形）を返す。
 * 未抽出なら抽出してから返す */
export async function getPsdLayerTree(
  absPath: string,
  options?: PsdLayerStoreOptions
): Promise<PersistedLayers> {
  return ensureLayers(absPath, options?.signal);
}

/** 手順9のルートが使う: サムネイル一覧（WebP）の絶対パスを返す。未抽出なら抽出してから返す */
export async function getPsdLayerThumbsPath(
  absPath: string,
  options?: PsdLayerStoreOptions
): Promise<string> {
  const layers = await ensureLayers(absPath, options?.signal);
  return path.join(layers.layersDir, THUMBS_FILE_NAME);
}

/** `layers-v<N>/` 内の各ファイルへの絶対パスを組み立てる（route 側が個別ファイルを
 * 配信する際、命名規則をここに閉じ込めて重複させないため） */
export function layerPngPath(layers: PersistedLayers, id: number): string {
  return path.join(layers.layersDir, layerPngFileName(id));
}
export function groupMaskPngPath(layers: PersistedLayers, id: number): string {
  return path.join(layers.layersDir, groupMaskPngFileName(id));
}
export function savedPngPath(layers: PersistedLayers): string {
  return path.join(layers.layersDir, SAVED_FILE_NAME);
}
export function mergedPngPath(layers: PersistedLayers): string {
  return path.join(layers.layersDir, MERGED_FILE_NAME);
}

/** テスト専用: inFlight をリセットする（セマフォ自体のリセットは
 * `renderSemaphore.ts`/`renderedImageStore.ts` 側の reset 関数を使う） */
export function resetPsdLayerStoreForTest(): void {
  inFlight.clear();
}
