import { BookOpen } from 'lucide-react';
import { FloatingMenuButton } from './FloatingMenuButton';
import { BookmarkMarkIcon } from './BookmarkMarkIcon';
import { ViewerAnchoredMenu } from './ViewerAnchoredMenu';
import { ViewerSpreadSelectMenu } from './ViewerSpreadSelectMenu';
import type { BookmarkMarkState } from './bookmarkMark';
import type { PageInfoTarget } from '../../hooks/viewer/usePageInfoFlow';

/** 見開きの左右選択中に渡す情報。target がどちらのボタンのメニューを開くかを決める */
export interface SpreadSelectProps {
  /** 開いている対象。null = 選択中でない（どちらのメニューも開かない） */
  target: PageInfoTarget | null;
  displayPages: readonly number[];
  bookmarkedPages: ReadonlySet<number>;
  onSelect: (page: number) => void;
  onCancel: () => void;
}

interface Props {
  bookmarkMark: BookmarkMarkState;
  onOpenPageInfo: () => void;
  onOpenPageAttributes: () => void;
  /** 見開きの左右選択中だけ渡す */
  spreadSelect?: SpreadSelectProps;
}

/**
 * 下部バーの「ページ属性」「しおり」ボタン。見開き中に押すと、押したボタンの真上に
 * 左右ページ選択のポップメニュー（ViewerAnchoredMenu + ViewerSpreadSelectMenu）が開く
 * （旧: 全画面オーバーレイ ViewerSpreadSelectOverlay。バーを隠さずに選べる）。
 */
export function ViewerPageActionButtons({
  bookmarkMark,
  onOpenPageInfo,
  onOpenPageAttributes,
  spreadSelect
}: Props) {
  const isMarked = bookmarkMark.kind !== 'none';
  const dismiss = () => spreadSelect?.onCancel();
  const spreadMenu = spreadSelect && (
    <ViewerSpreadSelectMenu
      displayPages={spreadSelect.displayPages}
      bookmarkedPages={spreadSelect.bookmarkedPages}
      onSelect={spreadSelect.onSelect}
    />
  );

  return (
    <div className='flex items-center gap-1'>
      <ViewerAnchoredMenu
        open={spreadSelect?.target === 'attribute'}
        onDismiss={dismiss}
        contentClassName='max-w-[calc(100vw-2rem)]'
        trigger={
          <FloatingMenuButton
            icon={<BookOpen className='size-5' />}
            label='ページ属性を編集'
            iconOnly
            onClick={onOpenPageAttributes}
          />
        }
      >
        {spreadMenu}
      </ViewerAnchoredMenu>
      <ViewerAnchoredMenu
        open={spreadSelect?.target === 'bookmark'}
        onDismiss={dismiss}
        contentClassName='max-w-[calc(100vw-2rem)]'
        trigger={
          <FloatingMenuButton
            icon={<BookmarkMarkIcon mark={bookmarkMark} />}
            label='ブックマークを追加'
            title={
              isMarked ? 'ブックマークを編集（評価・タグ）' : 'ブックマークを追加（評価・タグ）'
            }
            iconOnly
            onClick={onOpenPageInfo}
          />
        }
      >
        {spreadMenu}
      </ViewerAnchoredMenu>
    </div>
  );
}
