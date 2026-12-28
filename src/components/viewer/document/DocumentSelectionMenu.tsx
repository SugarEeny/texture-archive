import { Bookmark } from 'lucide-react';

interface DocumentSelectionMenuProps {
  visible: boolean;
  onAddBookmark: () => void;
}

/**
 * テキスト選択中に表示する軽量メニュー（範囲しおり作成）。
 * 画面下部中央に固定表示し、選択位置に追従はしない（実装簡素・操作性優先）。
 */
export function DocumentSelectionMenu({ visible, onAddBookmark }: DocumentSelectionMenuProps) {
  if (!visible) return null;
  return (
    <div className='fixed inset-x-0 bottom-[calc(4rem+var(--viewer-safe-bottom,0px))] z-40 flex justify-center'>
      <button
        type='button'
        onClick={onAddBookmark}
        className='flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm text-primary-foreground shadow-lg'
      >
        <Bookmark className='size-4' />
        ブックマークに追加
      </button>
    </div>
  );
}
