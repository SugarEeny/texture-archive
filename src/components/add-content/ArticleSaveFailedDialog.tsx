import { Button } from '@/components/ui/button';
import { UnifiedModal } from '../UnifiedModal';
import type { ArticleSaveFailure } from '../../services/articles/saveArticleDrafts';

interface Props {
  open: boolean;
  failures: readonly ArticleSaveFailure[];
  /** 再試行の送信中。ボタンを無効にして二重送信を防ぐ */
  retrying: boolean;
  onRetry: () => void;
  onSkip: () => void;
}

const noop = () => {};

/**
 * 作品は作成済みで、記事の保存だけが失敗したときの確認。アップロードの enqueue の手前で止まり、
 * 「もう一度保存」か「記事を保存せず続ける」を選ばせる。
 * **閉じる操作では閉じない**: Esc は onOpenChange を無視し、背景クリック・ブラウザの戻りは
 * UnifiedModal の指定で無効にする（閉じると待ちが解決せず、アップロードも始まらない）
 */
export function ArticleSaveFailedDialog({ open, failures, retrying, onRetry, onSkip }: Props) {
  return (
    <UnifiedModal
      open={open}
      onOpenChange={noop}
      closeOnBackdropClick={false}
      closeOnBrowserBack={false}
      className='w-full sm:max-w-md p-6 space-y-4'
    >
      <div role='alertdialog' aria-modal='true'>
        <h2 className='text-lg font-semibold'>
          作品は作成しましたが、記事 {failures.length} 件を保存できませんでした
        </h2>
        <ul className='mt-3 max-h-60 space-y-1 overflow-y-auto text-sm'>
          {failures.map((f) => (
            <li key={f.key}>
              <span className='font-medium'>{f.heading}</span>
              <span className='text-muted-foreground'> · {f.message}</span>
            </li>
          ))}
        </ul>
        <div className='mt-4 flex justify-end gap-2'>
          <Button variant='outline' onClick={onSkip} disabled={retrying}>
            記事を保存せず続ける
          </Button>
          <Button onClick={onRetry} disabled={retrying}>
            {retrying ? '保存中...' : 'もう一度保存'}
          </Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
