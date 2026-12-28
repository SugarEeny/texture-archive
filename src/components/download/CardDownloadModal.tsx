import { Button } from '@/components/ui/button';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { UnifiedModal } from '../UnifiedModal';
import type { ContentDetail } from '../../types/ui';
import { DownloadModal } from './DownloadModal';

interface Props {
  open: boolean;
  content: ContentDetail | null;
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
}

/**
 * 一覧カードから開くダウンロードモーダル。
 *
 * 詳細ページと違って作品の詳細を持っていないので、取得できるまでの待ちと
 * 失敗表示をここが引き受け、揃ったら `DownloadModal` に渡す。
 */
export function CardDownloadModal({ open, content, isLoading, error, onClose }: Props) {
  if (!open) return null;
  if (content) {
    return <DownloadModal open onOpenChange={(v) => !v && onClose()} content={content} />;
  }

  return (
    <UnifiedModal
      open
      onOpenChange={(v) => !v && onClose()}
      className='w-full sm:max-w-md p-6 space-y-4'
    >
      <h2 className='text-lg font-semibold'>ダウンロード</h2>
      {isLoading ? (
        <p className='text-sm text-muted-foreground flex items-center gap-2'>
          <BrandSpinner size={16} />
          作品を読み込んでいます…
        </p>
      ) : (
        <p role='alert' className='text-sm text-destructive'>
          {error ?? '作品の取得に失敗しました'}
        </p>
      )}
      <div className='flex justify-end'>
        <Button variant='outline' onClick={onClose}>
          閉じる
        </Button>
      </div>
    </UnifiedModal>
  );
}
