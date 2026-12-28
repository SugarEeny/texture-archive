import { ViewerBookmarkDetail } from './ViewerBookmarkDetail';
import { ViewerBookmarkListRow } from './ViewerBookmarkListRow';
import { ViewerBookmarkSplitLayout } from './ViewerBookmarkSplitLayout';
import type { BookmarkEntry } from './bookmarkEntry';
import type { ContentDetailBookmark } from '../../../types/ui';

interface Props {
  /** 表示順に並べた一覧（bookmarkEntry の build* の戻り値） */
  entries: BookmarkEntry[];
  /** 今の表示位置に当たる行の id（無ければ null → 「現在地へ」を出さない） */
  currentId: number | null;
  orderLabel: 'ページ順' | '時刻順';
  /** 移動（サムネ / 詳細の主ボタン / シート）。モーダルを閉じるのは呼び出し側 */
  onGoto: (entry: BookmarkEntry) => void;
  onEdit: (bookmark: ContentDetailBookmark) => void;
  onDelete: (bookmarkId: number) => void;
  /** 渡されたときだけ範囲に「ループ再生」を出す */
  onLoop?: (entry: BookmarkEntry) => void;
}

/**
 * ギャラリー（画像・動画）のブックマークタブの本体（案 C）。PC = 左に一覧 372px + 右に詳細ペイン /
 * SP（@max-3xl）= 一覧のみで、行を押すと下からシートが出る。骨組みは ViewerBookmarkSplitLayout
 * （音声と共用）で、ここはサムネつきの行と詳細を差し込むだけ。
 */
export function ViewerBookmarkSplit({ onGoto, onEdit, onDelete, onLoop, ...list }: Props) {
  return (
    <ViewerBookmarkSplitLayout
      {...list}
      listWidthClass='w-93'
      sheetTitle='ブックマークの詳細'
      renderRow={(entry, slot) => (
        <ViewerBookmarkListRow key={entry.id} entry={entry} onGoto={onGoto} {...slot} />
      )}
      renderDetail={(entry, { layout, onClose, grabHandlers }) => (
        <ViewerBookmarkDetail
          entry={entry}
          layout={layout}
          onClose={onClose}
          grabHandlers={grabHandlers}
          onGoto={onGoto}
          onEdit={onEdit}
          onDelete={onDelete}
          onLoop={onLoop}
        />
      )}
    />
  );
}
