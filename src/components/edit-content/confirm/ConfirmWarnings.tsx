import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Tag } from '../../common/Tag';
import { MODIFIED_PANEL } from '../../common/modifiedStyles';
import { cn } from '../../../lib/utils';
import type { EditConfirmView } from './buildEditConfirmView';

type Warnings = EditConfirmView['warnings'];

interface Props {
  warnings: Warnings;
  /** 区切り線の下に置く「ブックマークの行方」（ConfirmBookmarkCarry） */
  bookmarkCarry?: ReactNode;
}

/** タイトル行の頭に出す警告アイコン。狭い幅（@container）でだけ見える */
function InlineIcon() {
  return (
    <TriangleAlert
      className='mr-1.5 hidden size-4 -translate-y-px align-middle text-warning @max-sm:inline'
      aria-hidden
    />
  );
}

/** 固定表示の警告（ファイル再構築・スロット削除）。出すものが無ければ何も描かない */
export function ConfirmWarnings({ warnings, bookmarkCarry }: Props) {
  if (!warnings.showWarnings) return null;
  const { fileRebuild, slotDelete } = warnings;
  return (
    <div className='@container'>
      <div
        role='alert'
        className={cn(
          'flex gap-2 rounded-xl p-3 text-sm @max-sm:px-3 @max-sm:py-2.5',
          MODIFIED_PANEL
        )}
      >
        <TriangleAlert className='mt-0.5 size-4 shrink-0 text-warning @max-sm:hidden' aria-hidden />
        <div className='flex min-w-0 flex-1 flex-col gap-2'>
          {fileRebuild && (
            <div className='flex flex-col gap-1'>
              <p className='font-semibold'>
                <InlineIcon />
                {fileRebuild.title}
              </p>
              <p className='text-xs text-foreground'>{fileRebuild.description}</p>
            </div>
          )}
          {slotDelete && (
            <div
              className={cn(
                'flex flex-col gap-1',
                fileRebuild && 'border-t border-warning/30 pt-2'
              )}
            >
              <p className='font-semibold'>
                {!fileRebuild && <InlineIcon />}
                {slotDelete.title}
              </p>
              <p className='text-xs text-foreground'>{slotDelete.description}</p>
              <ul className='mt-1 flex flex-wrap gap-1'>
                {slotDelete.labels.map((label, i) => (
                  <li key={i}>
                    <Tag className='text-foreground'>{label}</Tag>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {bookmarkCarry && (
            <div className='flex flex-col gap-2 border-t border-warning/30 pt-2'>
              {bookmarkCarry}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
