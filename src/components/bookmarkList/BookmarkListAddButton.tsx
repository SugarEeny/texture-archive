/**
 * 責務: 「リストに追加」ボタン。PC はポップオーバー、SP は下シートで BookmarkListPicker を開く
 * 利用元: ビューアーのブックマーク詳細のアクション行（orchestrator が配線）
 * 依存: BookmarkListPicker / ViewerBookmarkSheet（SP。UnifiedModal stacked）/ useIsMobileLayout
 * 注意: ビューアーの UnifiedModal（カード z-70）の中に出るので PopoverContent は z-[80]（規約）。
 *       閉じている間は中身をマウントしない = 所属の取得は開いた時だけ。
 */
import { useMemo, useState } from 'react';
import { ListPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout';
import { ViewerBookmarkSheet } from '../viewer/list/ViewerBookmarkSheet';
import { BookmarkListPicker } from './BookmarkListPicker';

const LABEL = 'リストに追加';

interface Props {
  bookmarkId: number;
  /** 小説の写し（任意） */
  excerpt?: string;
  chapterTitle?: string;
  /** icon = アイコンだけ / labeled = 「リストに追加」付き */
  variant?: 'icon' | 'labeled';
  /** ボタンの見た目。一覧の行の中では ghost（文章ビューアーの目次モーダル） */
  tone?: 'outline' | 'ghost';
  className?: string;
}

export function BookmarkListAddButton({
  bookmarkId,
  excerpt,
  chapterTitle,
  variant = 'labeled',
  tone = 'outline',
  className
}: Props) {
  const isMobile = useIsMobileLayout();
  const [open, setOpen] = useState(false);
  const meta = useMemo(() => ({ excerpt, chapterTitle }), [excerpt, chapterTitle]);
  const hasMeta = excerpt !== undefined || chapterTitle !== undefined;
  const pickerMeta = hasMeta ? meta : undefined;

  const trigger =
    variant === 'icon' ? (
      <Button
        type='button'
        variant={tone}
        size='icon'
        aria-label={LABEL}
        title={LABEL}
        className={className}
        onClick={isMobile ? () => setOpen(true) : undefined}
      >
        <ListPlus aria-hidden />
      </Button>
    ) : (
      <Button
        type='button'
        variant={tone}
        className={className}
        onClick={isMobile ? () => setOpen(true) : undefined}
      >
        <ListPlus aria-hidden />
        {LABEL}
      </Button>
    );

  if (isMobile) {
    return (
      <>
        {trigger}
        <ViewerBookmarkSheet
          open={open}
          title='ブックマークリストに追加'
          onClose={() => setOpen(false)}
        >
          {({ requestClose, grabHandlers }) => (
            <>
              <div className='flex touch-none select-none justify-center pb-3' {...grabHandlers}>
                <span className='h-1 w-9 rounded-full bg-border' />
              </div>
              <BookmarkListPicker
                bookmarkId={bookmarkId}
                meta={pickerMeta}
                variant='sheet'
                onDone={requestClose}
              />
            </>
          )}
        </ViewerBookmarkSheet>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align='start' className='z-[80] w-[272px] p-2'>
        <BookmarkListPicker bookmarkId={bookmarkId} meta={pickerMeta} />
      </PopoverContent>
    </Popover>
  );
}
