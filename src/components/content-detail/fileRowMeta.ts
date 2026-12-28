import type { ContentDetailFile } from '../../types/ui';
import { audioTrackTitle } from '../../utils/audioTrackLabel';
import { fileDisplayName } from '../../utils/fileDisplayName';

/** ファイル一覧の行の高さ。Virtuoso の fixedItemHeight と揃える（docs/design_system.md §7.7-2） */
export const FILE_ROW_HEIGHT = 44;

/**
 * 一覧に出すラベル。音声はメタデータの曲名（無ければ元の名前 → 保存名の拡張子を落としたもの）、
 * それ以外は元の名前（採録から取り込んだもの。無ければ保存名）そのまま（manga の vol1.cbz 等は拡張子込みが意味を持つ）。
 *
 * 絞り込みもこの表示名で行う。見えている文字で絞れないと使えないため。
 */
export function fileRowLabel(file: ContentDetailFile, isAudio: boolean): string {
  return isAudio ? audioTrackTitle(file) : (fileDisplayName(file) ?? '-');
}

/**
 * 行を積んだリストの高さの上限（px）。ここを超えたらリスト側がスクロールする。
 * 32rem = 11.6行ぶん。詳細ページの他のタブ（グリッド4列で2〜3段）と同じくらいの丈で、
 * これ以上伸ばすとページのスクロールとリストのスクロールが二重に見える。
 */
export const FILE_LIST_MAX_HEIGHT = 512;

export interface ListBox {
  /** スクローラに与える高さ（px） */
  height: number;
  /** 上限で頭打ちになったか。下端に境界の線が要るかの判断に使う */
  isCapped: boolean;
}

/**
 * 行数からリストの箱を決める（§7.7）。
 *
 * **高さを固定しない。** 以前は 420px 固定で、1ファイルの作品でも 420px の空白が残り、
 * 30ファイルの作品でも 420px しか見えなかった。件数ぶん伸ばして上限だけ決める。
 *
 * 上限に達していない間は最後の行の下端がそのまま箱の下端になるので、
 * 呼び出し側は下の境界線を足さない（足すと最後の行の罫線と二重になる）。
 */
export function listBox(count: number, rowHeight = FILE_ROW_HEIGHT): ListBox {
  const natural = Math.max(0, count) * rowHeight;
  return {
    height: Math.min(natural, FILE_LIST_MAX_HEIGHT),
    isCapped: natural > FILE_LIST_MAX_HEIGHT
  };
}
