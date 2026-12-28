import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { SquareThumb } from '../common/SquareThumb';
import { ON_ART_CHIP } from '../content-detail/detailChip';

interface ThumbProps {
  src: string | null;
  alt: string;
  contentTypeId: string;
  /** false なら、ビューアーではなく詳細ページへ飛ぶことをチップで示す */
  opensInViewer: boolean;
}

/** 読了画面のカードの絵 */
export function CompletionCardThumb({ src, alt, contentTypeId, opensInViewer }: ThumbProps) {
  return (
    <SquareThumb
      src={src}
      alt={alt}
      contentTypeId={contentTypeId}
      iconSize={32}
      bottom={
        opensInViewer ? undefined : (
          <div className='p-1.5'>
            <span className={`${ON_ART_CHIP} inline-flex items-center gap-1`}>
              <ExternalLink size={14} aria-hidden />
              詳細ページで開く
            </span>
          </div>
        )
      }
    />
  );
}

/** 読了画面のカードの文字。ボタンとリンクの中に置くので span で組む */
export function CompletionCardCaption({ label, title }: { label: ReactNode; title: string }) {
  return (
    <span className='flex flex-col gap-0.5 px-1'>
      <span className='truncate text-xs font-medium text-muted-foreground'>{label}</span>
      <span className='line-clamp-2 min-h-[2lh] text-sm font-semibold text-foreground'>
        {title}
      </span>
    </span>
  );
}
