import type { ContentDetail } from '../types/ui';
import { relationsForTab } from './contentRelationDisplay';

export type DetailTabId = 'info' | 'bookmarks' | 'variants' | 'relations' | 'files' | 'series';

export interface DetailTab {
  id: DetailTabId;
  label: string;
  /** タブ見出しに添える件数。null なら数を出さない */
  count: number | null;
}

/**
 * 既定で開くタブ。
 *
 * **「情報」にする。** 4タブだった頃は「ファイル」を既定にしていたが、その根拠は
 * 基本情報が左の固定サイドに常時出ていて、タブを開かなくても素性が分かることだった。
 * 基本情報を情報タブへ移した以上その前提は消えるので、既定も情報へ戻す。
 */
export const DEFAULT_DETAIL_TAB: DetailTabId = 'info';

/** タブの出し分けに必要なものだけ narrow して受ける（テストに全 fixture が要らなくなる） */
export type DetailTabSource = Pick<
  ContentDetail,
  | 'files'
  | 'bookmarks'
  | 'fileSource'
  | 'childVariants'
  | 'seriesId'
  | 'relatedSeries'
  | 'relations'
  | 'nextWork'
>;

/**
 * 作品詳細のタブ一覧を組み立てる（リファレンス DetailB / docs/design_system.md §7.7）。
 *
 * **「その概念が無い作品では出さない」。** 常に出すのは情報・しおり・ファイルの3つだけ。
 * 71作品の実データではバリアントを持つのが2件・シリーズ所属が27件・しおり有が2件で、
 * 6タブを常に並べると典型的な作品は 3/6 が空タブになる。押す場所が動く不便より、
 * 中身の無いタブを4つ押させる不便のほうが大きい。
 *
 * **しおりだけは0件でも出す。** 空の表示が「ビューアーで開いて付けられる」という次の一手を示すため
 * （記事・シリーズ・バリアントには0件のときに提示できる導線が無い）。
 *
 * **記事は専用のタブを持たない。** 記事は作品（`childVariants`）なので、バリアントタブに並ぶ。
 */
export function buildDetailTabs(content: DetailTabSource): DetailTab[] {
  const tabs: DetailTab[] = [{ id: 'info', label: '情報', count: null }];

  tabs.push({ id: 'bookmarks', label: 'ブックマーク', count: content.bookmarks.length });

  if (content.childVariants.length > 0) {
    tabs.push({ id: 'variants', label: 'バリアント', count: content.childVariants.length });
  }

  // 「続きの作品」に出している 1 件は数えない。残りが無ければタブごと出さない
  const related = relationsForTab(content.relations, content.nextWork).length;
  if (related > 0) {
    tabs.push({ id: 'relations', label: '関連', count: related });
  }

  // 実体を別作品から借りている場合はファイル数が自分のものではないので数を出さない
  tabs.push({
    id: 'files',
    label: 'ファイル',
    count: content.fileSource ? null : content.files.length
  });

  // シリーズに属していても、他に持っている巻が無ければ並べるものが無い
  if (content.seriesId != null && content.relatedSeries.length > 0) {
    tabs.push({ id: 'series', label: 'シリーズ', count: content.relatedSeries.length });
  }

  return tabs;
}

/**
 * 選択中のタブが一覧から消えたときの落とし先を決める。
 *
 * バリアント・シリーズは件数で消えうるので、消えた瞬間に
 * 何も表示されない状態を作らない。`ViewerListModal` が同じ配慮をしている。
 */
export function resolveActiveDetailTab(tabs: DetailTab[], requested: string): DetailTabId {
  const found = tabs.find((t) => t.id === requested);
  if (found) return found.id;
  const fallback = tabs.find((t) => t.id === DEFAULT_DETAIL_TAB) ?? tabs[0];
  return fallback.id;
}
