/**
 * 責務: psd レイヤーパネルの画面側で使う純関数群。
 *       - 作品のファイル一覧から「どのページが psd か」を判定する
 *       - レイヤーの木からチップ（ピル）一覧を組み立てる
 *       - 反転集合（flips）を絡めた実効的な可視判定・トグル・保留差分（スピナー用）
 * 利用元: usePsdLayerPanel（手順12予定）・pageGrouping の forceSingle（手順12/18予定）
 * 依存: types/psdLayers の PsdLayerNodeDto（型のみ）
 * 注意: findPsdPageNumbers は server/helpers/viewerPaging.ts の resolvePageLocation と
 *       同じ「fileIndex 順の n 番目のファイル = n ページ目」の対応を前提にする
 *       （並び替え・pdf コンテナ判定は viewerPageMapping.ts に寄せてある。
 *       viewerPageFile.ts の resolvePageFile と対応を共有）。
 *       psd 判定に限定した簡易版なので、pdf コンテナ（entryIndex を持つページ）は
 *       常に対象外（psd が pdf の中のページとして現れることは無い）。
 *       他の関数は木を辿るため引数に layers を取るが、呼び出し側（フック）は
 *       常に同じ layers から得た id を渡す前提（別ページの id を渡すのはバグ）。
 */
import type { PsdLayerNodeDto } from '../types/psdLayers';
import { isPdfBackedFiles, sortFilesByIndex } from './viewerPageMapping';

/** findPsdPageNumbers が受け取る最小限のファイル情報（ContentDetailFile のサブセット） */
export interface PsdCandidateFile {
  fileIndex: number;
  fileName: string | null;
}

export interface PsdChipGroup {
  group: PsdLayerNodeDto;
  chips: PsdLayerNodeDto[];
}

const PSD_EXTENSION = '.psd';

/**
 * 作品のファイル一覧と作品形式（contentTypeId）から、psd 表示の対象になる
 * ページ番号（1 始まり）を返す。
 * - 作品形式が 'image' 以外は対象外（manga/cg は cbz 内のエントリがページなので
 *   ファイル数とページ数が一致しない）
 * - 先頭ファイル（fileIndex 最小）が .pdf なら PDF コンテナとして扱い対象外
 * - それ以外は fileIndex 順に並べた n 番目のファイルが n ページ目。拡張子は
 *   大文字小文字を区別せず判定し、.psd のみを対象にする（.clip は対象外）
 *
 * 失敗時の扱い: 投げない。fileName が null 等の想定外の値は単に無視する
 */
export function findPsdPageNumbers(
  files: readonly PsdCandidateFile[],
  contentTypeId: string
): ReadonlySet<number> {
  const pages = new Set<number>();
  if (contentTypeId !== 'image') return pages;
  if (isPdfBackedFiles(files)) return pages;

  sortFilesByIndex(files).forEach((file, index) => {
    if (file.fileName?.toLowerCase().endsWith(PSD_EXTENSION)) pages.add(index + 1);
  });
  return pages;
}

/**
 * 第1階層のグループごとに、その直下のノード（サブフォルダ含む）をチップにする。
 * clipped なノードはチップから除く（ユーザー決定）。第1階層の単独レイヤー（kind: 'layer'）は
 * チップグループを持たないので、出力に現れない
 *
 * 失敗時の扱い: 投げない
 */
export function buildChipGroups(layers: readonly PsdLayerNodeDto[]): PsdChipGroup[] {
  const groups: PsdChipGroup[] = [];
  for (const node of layers) {
    if (node.kind !== 'group') continue;
    const children = node.children ?? [];
    groups.push({ group: node, chips: children.filter((child) => !child.clipped) });
  }
  return groups;
}

/** id から root までの経路（root 側が先頭、target 自身が末尾）。見つからなければ null */
function findAncestorPath(nodes: readonly PsdLayerNodeDto[], id: number): PsdLayerNodeDto[] | null {
  for (const node of nodes) {
    if (node.id === id) return [node];
    if (node.children) {
      const childPath = findAncestorPath(node.children, id);
      if (childPath) return [node, ...childPath];
    }
  }
  return null;
}

function findNodeById(nodes: readonly PsdLayerNodeDto[], id: number): PsdLayerNodeDto | undefined {
  const path = findAncestorPath(nodes, id);
  return path ? path[path.length - 1] : undefined;
}

/** 保存時の visible を flips で反転した「自分自身の」可視状態。renderable:false は反転を無視する */
function selfVisible(node: PsdLayerNodeDto, flips: ReadonlySet<number>): boolean {
  if (!node.renderable) return node.visible;
  return flips.has(node.id) ? !node.visible : node.visible;
}

/**
 * 反転集合を適用した「実効的な」可視判定。root から id までの経路の selfVisible を
 * AND で畳む（祖先のどこかが非表示なら、実効的には見えない。ピルを淡色にする判定に使う）。
 * renderable:false のノードは自分自身の反転を無視するが、祖先としての可視判定には
 * 通常どおり関与する
 *
 * 失敗時の扱い: 投げない。id が layers の木に無ければ false を返す
 * （未知の id は「見えない」扱いに倒すのが安全側 — ピルが淡色になるだけで実害が無い）
 */
export function isEffectivelyVisible(
  id: number,
  flips: ReadonlySet<number>,
  layers: readonly PsdLayerNodeDto[]
): boolean {
  const path = findAncestorPath(layers, id);
  if (!path) return false;
  return path.every((node) => selfVisible(node, flips));
}

/** グループを除いたレイヤー数（件数バッジ用）。失敗時の扱い: 投げない */
export function countLayers(layers: readonly PsdLayerNodeDto[]): number {
  let count = 0;
  for (const node of layers) {
    if (node.kind === 'layer') count += 1;
    else if (node.children) count += countLayers(node.children);
  }
  return count;
}

/**
 * 反転集合に id を追加/削除した新しい Set を返す（元の flips は変更しない）。
 * renderable:false のノード（調整レイヤー等）はトグルできないので変えずに返す。
 * id が layers の木に無い場合も同様に変えない（ページ遷移直後のクリック等、
 * ピルが指す木が既に古くなっているレースへの防御）
 *
 * 失敗時の扱い: 投げない
 */
export function toggleFlip(
  flips: ReadonlySet<number>,
  id: number,
  layers: readonly PsdLayerNodeDto[]
): Set<number> {
  const next = new Set(flips);
  const node = findNodeById(layers, id);
  if (!node || !node.renderable) return next;
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/**
 * 望む反転集合（desired）と確定済みの反転集合（applied）の対称差。
 * 合成 API がまだ desired に追従していないピル（スピナーを出す対象）の導出に使う
 *
 * 失敗時の扱い: 投げない
 */
export function pendingIds(
  desired: ReadonlySet<number>,
  applied: ReadonlySet<number>
): Set<number> {
  const result = new Set<number>();
  for (const id of desired) if (!applied.has(id)) result.add(id);
  for (const id of applied) if (!desired.has(id)) result.add(id);
  return result;
}
