import { DuplicateChoiceGroup } from './DuplicateChoiceGroup';
import type { DuplicateTransferChoice } from '@/types/duplicates';

const CHOICES = [
  { value: 'transfer' as const, label: '引き継ぎ' },
  { value: 'discard' as const, label: '破棄' }
];

interface Props {
  progress: DuplicateTransferChoice;
  bookmarks: DuplicateTransferChoice;
  /** 両者のファイル数が違う。既定を「捨てる」にした理由を画面にも出す */
  fileCountMismatch: boolean;
  disabled: boolean;
  onProgressChange: (value: DuplicateTransferChoice) => void;
  onBookmarksChange: (value: DuplicateTransferChoice) => void;
}

/**
 * 実体を寄せるときの進捗・しおりの扱い。
 *
 * 既定は「移す」だが、**両者のファイル数が違う場合は「捨てる」**。
 * A の 3 番目のファイルと B の 3 番目が同じ中身とは限らないため
 *（片方が 1 つの cbz、片方が 3 分割 zip というケースがある）。
 */
export function DuplicateLinkOptions({
  progress,
  bookmarks,
  fileCountMismatch,
  disabled,
  onProgressChange,
  onBookmarksChange
}: Props) {
  return (
    <div className='space-y-3 rounded-lg border border-border bg-muted p-3'>
      <div className='flex flex-wrap items-center gap-3'>
        <span className='w-24 text-sm'>進捗</span>
        <DuplicateChoiceGroup
          label='進捗'
          value={progress}
          choices={CHOICES}
          disabled={disabled}
          onChange={onProgressChange}
        />
      </div>
      <div className='flex flex-wrap items-center gap-3'>
        <span className='w-24 text-sm'>ブックマーク</span>
        <DuplicateChoiceGroup
          label='ブックマーク'
          value={bookmarks}
          choices={CHOICES}
          disabled={disabled}
          onChange={onBookmarksChange}
        />
      </div>
      {fileCountMismatch && (
        <p role='alert' className='text-xs text-muted-foreground'>
          ファイル数が違うため既定を「破棄」にしています。
          何番目のファイルかで位置を持つので、構成が違うと読書位置が別の場所を指します。
        </p>
      )}
      <p className='text-xs text-muted-foreground'>
        注釈（ページ単位のタグ）は指す先のページが無くなるため必ず削除されます。
      </p>
    </div>
  );
}
