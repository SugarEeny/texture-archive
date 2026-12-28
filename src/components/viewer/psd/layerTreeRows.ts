/**
 * 責務: レイヤーの木を「開閉状態（openIds）」に従って平坦化する純関数と、既定の開閉状態
 *       （第1階層のグループだけ開く）を導出する純関数。`ViewerLayerTree`（PC）と
 *       `ViewerLayerSheet`（SP）の両方から使う
 * 利用元: ViewerLayerTree.tsx / ViewerLayerSheet.tsx
 * 依存: types/psdLayers の PsdLayerNodeDto（型のみ）
 * 注意:
 *   - 帯（`ViewerLayerStrip`）は1行の別の形（横一列のチップ）なので、ここには寄せていない
 *   - id は木ごとの先行順の番号（ページを跨ぐと衝突しうる）。呼び出し側は
 *     `tree.data?.stamp` が変わったら `openIds` を `defaultOpenIds` で作り直すこと
 *     （effect ではなくレンダー中の比較で。`ViewerLayerTree.tsx` の JSDoc を参照）
 */
import type { PsdLayerNodeDto } from '../../../types/psdLayers';

export interface FlatLayerRow {
  node: PsdLayerNodeDto;
  depth: number;
  /** 第1階層でグループの並びの後に単独レイヤーが続く境目に立てる区切り線 */
  showDivider: boolean;
}

/** 第1階層のグループだけを既定で開く（キャンバス OptionC2-* / SP-Light-Tree に合わせる） */
export function defaultOpenIds(layers: readonly PsdLayerNodeDto[] | null): Set<number> {
  const ids = new Set<number>();
  if (!layers) return ids;
  for (const node of layers) if (node.kind === 'group') ids.add(node.id);
  return ids;
}

/**
 * 木を openIds に従って縦一列に平坦化する。第1階層で「グループの並びの後に単独レイヤーが
 * 続く境目」にだけ showDivider を立てる（直前の第1階層きょうだいが group で、自分が layer の
 * ときだけ）。閉じたグループの子は含めない
 */
export function flattenLayerRows(
  layers: readonly PsdLayerNodeDto[],
  openIds: ReadonlySet<number>
): FlatLayerRow[] {
  const out: FlatLayerRow[] = [];
  walk(layers, 0, openIds, out);
  return out;
}

function walk(
  nodes: readonly PsdLayerNodeDto[],
  depth: number,
  openIds: ReadonlySet<number>,
  out: FlatLayerRow[]
): void {
  let prevWasGroup = false;
  for (const node of nodes) {
    out.push({ node, depth, showDivider: depth === 0 && prevWasGroup && node.kind === 'layer' });
    prevWasGroup = node.kind === 'group';
    if (node.kind === 'group' && node.children && openIds.has(node.id)) {
      walk(node.children, depth + 1, openIds, out);
    }
  }
}
