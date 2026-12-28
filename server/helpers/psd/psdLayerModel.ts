/**
 * psd レイヤーの木の内部モデル（手順7a）。ag-psd の `Psd.children` から、
 * DTO（手順3）・合成器（手順6）の両方が必要とする木構造・id・種別・マスクの
 * **メタデータ**（画素は含まない）を組み立てる。
 *
 * **画素は一切デコードしない**（`getLayerImageData`/`getLayerMaskImageData` を
 * 呼ばない）。実物は 57MP × 70 レイヤーあり、全レイヤーの画素を同時に持つと
 * メモリを圧迫するため、画素の decode・配置・縮小は手順7bの `psdLayerExtract.ts`
 * が1レイヤーずつ行う（このファイルはメタデータだけなので、木全体を一括で
 * 組み立てても軽い）。マスクは `PsdMaskPlan`（defaultColor/density/保存範囲を
 * 解決済みの「レシピ」）までを持ち、実際の画素配列は 7b が
 * `node.sourceLayer` から取り出す。
 *
 * ## id（手順3 DTO の `id`、合成モードのビット位置と対応）
 * **上からの先行順**（pre-order、フロント向け DTO と同じ「上から順」）で振る。
 * ag-psd の `children` は下から上の順で並んでいるため、id を数える走査だけ
 * 逆順に辿る（実際に組み立てるノードの並びは ag-psd の並び＝下から上のまま —
 * 合成器（`psdLayerCompositor.ts`）がそのまま消費できるようにするため）
 *
 * ## clipping / clipped
 * このモデルは合成器と同じ `clipping` という名前で持つ。DTO 側（手順9予定）は
 * `clipped` という名前で公開する（ピルから除くため）が、値は同じなので
 * リネームするだけでよい — ここでは1つの名前だけを持つ
 *
 * ## blendClippendElements（Blend Clipped Layers as Group）
 * v1 はこのオプションが常に ON であるかのように合成する（`psdLayerCompositor.ts`
 * 参照）。直後にクリップされた兄弟を持つレイヤーで `blendClippendElements` が
 * 明示的に false の場合は、その旨を `logger.info` で記録する（計画どおり）
 */
import type { Layer, Psd } from 'ag-psd';
import { resolveBlendModeId, type BlendModeId } from './psdBlendModes';
import { logger } from '../logger';

const MODULE = 'psdLayerModel';

export type PsdModelNodeKind = 'layer' | 'group';

/**
 * マスクの解決済み「レシピ」。画素はまだ含まない（7b が
 * `getLayerMaskImageData(sourceLayer)` で取り出し、defaultValue で埋めた
 * キャンバスへ `left/top/width/height` の位置に貼り、density を適用する）。
 * feather は対象外（手順6bの実測・コメント参照）
 */
export interface PsdMaskPlan {
  /** 0..1（`defaultColor`/255）。保存範囲の外側を埋める値 */
  defaultValue: number;
  /** 0..1（`userMaskDensity`。1 で素通し、`lerp(1, raw, density)` と同じ式） */
  density: number;
  /** マスクの保存範囲（絶対キャンバス座標に解決済み。`positionRelativeToLayer` が
   * true の場合は `sourceLayer.left/top` を足してある） */
  left: number;
  top: number;
  width: number;
  height: number;
}

interface PsdModelNodeBase {
  id: number;
  /** NFC 正規化済み */
  name: string;
  kind: PsdModelNodeKind;
  /** 保存時の表示状態（Photoshop の目のアイコン） */
  visible: boolean;
  /** false = 調整レイヤー等。合成に含めない（実際の色調補正はしない） */
  renderable: boolean;
  /** レイヤー不透明度 × フィル不透明度（0..1） */
  opacity: number;
  blendMode: BlendModeId;
  /** true = クリッピングレイヤー（DTO では `clipped` という名前で公開する） */
  clipping: boolean;
  maskPlan: PsdMaskPlan | null;
  /** 手順7b が画素を取り出すための、ag-psd の元レイヤーへの参照。
   * DTO・合成器への変換では使わない（画素 decode 専用） */
  sourceLayer: Layer;
}

export interface PsdModelLayerNode extends PsdModelNodeBase {
  kind: 'layer';
}

export interface PsdModelGroupNode extends PsdModelNodeBase {
  kind: 'group';
  /** true = pass through（`blendMode` は無視される。合成器と同じ扱い） */
  isPassThrough: boolean;
  /** 下から上の順（ag-psd の並びのまま。DTO 側で反転する） */
  children: PsdModelNode[];
}

export type PsdModelNode = PsdModelLayerNode | PsdModelGroupNode;

export interface PsdLayerModel {
  width: number;
  height: number;
  /** 下から上の順（ag-psd の並びのまま） */
  nodes: PsdModelNode[];
}

function resolveMaskPlan(layer: Layer): PsdMaskPlan | null {
  const mask = layer.mask;
  if (!mask || mask.disabled) return null;

  const maskLeft = mask.left ?? 0;
  const maskTop = mask.top ?? 0;
  const width = (mask.right ?? maskLeft) - maskLeft;
  const height = (mask.bottom ?? maskTop) - maskTop;
  const left = mask.positionRelativeToLayer ? (layer.left ?? 0) + maskLeft : maskLeft;
  const top = mask.positionRelativeToLayer ? (layer.top ?? 0) + maskTop : maskTop;

  return {
    defaultValue: (mask.defaultColor ?? 0) / 255,
    density: mask.userMaskDensity ?? 1,
    left,
    top,
    width,
    height
  };
}

/** 上からの先行順（pre-order）で id を振る。`layers` は下から上の順なので、
 * 数える走査だけ逆順に辿る（実際のノードの並びは変えない） */
function assignIds(
  layers: readonly Layer[],
  idByLayer: Map<Layer, number>,
  counter: { next: number }
): void {
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i];
    idByLayer.set(layer, counter.next++);
    if (layer.children) assignIds(layer.children, idByLayer, counter);
  }
}

function buildNode(layer: Layer, idByLayer: Map<Layer, number>): PsdModelNode {
  const id = idByLayer.get(layer) as number;
  const name = (layer.name ?? '').normalize('NFC');
  const visible = !layer.hidden;
  const renderable = !layer.adjustment;
  const opacity = (layer.opacity ?? 1) * (layer.fillOpacity ?? 1);
  const clipping = layer.clipping === true;
  const maskPlan = resolveMaskPlan(layer);

  if (layer.children) {
    const isPassThrough = layer.blendMode === 'pass through';
    return {
      id,
      name,
      kind: 'group',
      visible,
      renderable,
      opacity,
      clipping,
      maskPlan,
      sourceLayer: layer,
      // pass through は画素式を持たないため resolveBlendModeId に渡さない
      // （渡すと known:false で握りつぶされ、'pass through' か本当に未知かが
      // 区別できなくなる。孤立グループの blendMode だけ解決すればよい）
      blendMode: isPassThrough ? 'normal' : resolveBlendModeId(layer.blendMode).id,
      isPassThrough,
      children: buildSiblings(layer.children, idByLayer)
    };
  }

  return {
    id,
    name,
    kind: 'layer',
    visible,
    renderable,
    opacity,
    clipping,
    maskPlan,
    sourceLayer: layer,
    blendMode: resolveBlendModeId(layer.blendMode).id
  };
}

/** 兄弟配列（下から上の順）をまとめて変換する。blendClippendElements の記録は
 * ここで行う（直後の兄弟が clipping かどうかは兄弟配列を見ないと判定できないため） */
function buildSiblings(layers: readonly Layer[], idByLayer: Map<Layer, number>): PsdModelNode[] {
  return layers.map((layer, i) => {
    const nextIsClipped = layers[i + 1]?.clipping === true;
    if (nextIsClipped && layer.blendClippendElements === false) {
      logger.info(MODULE, 'blendClippendElements is false but treated as enabled in v1', {
        name: layer.name
      });
    }
    return buildNode(layer, idByLayer);
  });
}

/** psd の木の内部モデルを組み立てる（画素は一切デコードしない。上記 JSDoc 参照） */
export function buildPsdLayerModel(psd: Psd): PsdLayerModel {
  const layers = psd.children ?? [];
  const idByLayer = new Map<Layer, number>();
  assignIds(layers, idByLayer, { next: 0 });
  return {
    width: psd.width,
    height: psd.height,
    nodes: buildSiblings(layers, idByLayer)
  };
}
