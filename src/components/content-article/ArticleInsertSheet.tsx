import { BottomSheet } from '../BottomSheet';
import type { InsertSection } from '../../utils/articleDrafts/insertSources';
import { ArticleInsertPanel } from './ArticleInsertPanel';

/**
 * 挿入元の下からのシート（SP。左列が隠れる幅で、左列の挿入元の代わりになる）。
 * 既存の BottomSheet に挿入元のパネルを載せ、1 枚挿したら閉じる。
 * 本文の textarea はシートを開くとフォーカスを失うが、selectionStart は textarea に残るので
 * 挿入位置は変わらない（insertSnippet が textarea の選択範囲を読む）
 */
export function ArticleInsertSheet({
  open,
  onOpenChange,
  sections,
  onAddVariant
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sections: readonly InsertSection[];
  /** 空状態の「差分を追加」。押したらシートも閉じる */
  onAddVariant?: () => void;
}) {
  const handleInserted = () => onOpenChange(false);
  const handleAddVariant = onAddVariant
    ? () => {
        onAddVariant();
        onOpenChange(false);
      }
    : undefined;
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title='挿入元の選択'>
      <div className='flex min-h-0 flex-1 flex-col gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]'>
        <h2 className='text-base font-semibold'>画像・ファイルを挿入</h2>
        <ArticleInsertPanel
          sections={sections}
          onInserted={handleInserted}
          onAddVariant={handleAddVariant}
        />
      </div>
    </BottomSheet>
  );
}
