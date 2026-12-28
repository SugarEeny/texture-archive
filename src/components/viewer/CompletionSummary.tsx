import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import type { CompletionSummary as Summary } from '../../utils/completionDisplay';
import { ContentProgressBar } from '../ContentProgressBar';
import { SquareThumb } from '../common/SquareThumb';

interface Props extends Summary {
  /** 操作列。PC は右上、SP は要約の下に全幅で置く */
  children?: ReactNode;
}

/** 読了画面の「いま読み終えた作品」。祖先の @container（@xl）で横並びに切り替わる */
export function CompletionSummary({
  title,
  thumbnailUrl,
  contentTypeId,
  pagesLabel,
  children
}: Props) {
  return (
    <div className='flex flex-col gap-4 @xl:flex-row @xl:items-start @xl:justify-between'>
      <div className='flex min-w-0 items-center gap-4'>
        <SquareThumb
          src={thumbnailUrl}
          alt={title}
          contentTypeId={contentTypeId}
          iconSize={32}
          className='w-24 shrink-0'
          bottom={<ContentProgressBar progressPercent={100} isCompleted />}
        />
        <div className='flex min-w-0 flex-col gap-1'>
          <p className='flex items-center gap-1 text-xs font-medium text-muted-foreground'>
            <Check size={14} aria-hidden />
            読了
          </p>
          <h2 className='line-clamp-2 text-lg font-bold text-foreground @xl:text-xl'>{title}</h2>
          {pagesLabel && <p className='text-sm text-muted-foreground'>{pagesLabel}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}
