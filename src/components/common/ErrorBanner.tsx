import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { cn } from '@/lib/utils';

interface Props {
  error: string | null;
  onDismiss: () => void;
  /** 案内に添える操作（例: 「その他ファイルにする」） */
  action?: { label: string; onClick: () => void };
}

/** 画面上部にフロート表示するエラーバナー。error が null になっても 300ms は表示を維持する */
export function ErrorBanner({ error, onDismiss, action }: Props) {
  const [isVisible, setIsVisible] = useState(false);
  const [displayed, setDisplayed] = useState<string | null>(null);

  useEffect(() => {
    if (error) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- フェードアウト維持のためのタイマー状態機械
      setDisplayed(error);
      setIsVisible(true);
    } else {
      setIsVisible(false);
      const timer = setTimeout(() => setDisplayed(null), 300);
      return () => clearTimeout(timer);
    }
  }, [error]);

  if (!displayed) return null;

  return createPortal(
    <div
      className={cn(
        'fixed top-20 left-1/2 -translate-x-1/2 z-1001 w-full max-w-xl px-4',
        'transition-all duration-300',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2'
      )}
    >
      <Alert variant='destructive' className='rounded-xl'>
        <AlertDescription className='flex items-center justify-between'>
          <span>{displayed}</span>
          {action && (
            <button
              type='button'
              className='ml-4 shrink-0 rounded-sm border border-destructive px-2 py-0.5 text-sm hover:bg-accent'
              onClick={action.onClick}
            >
              {action.label}
            </button>
          )}
          <button
            type='button'
            aria-label='閉じる'
            className='text-destructive-foreground/70 hover:text-destructive-foreground ml-4'
            onClick={onDismiss}
          >
            ×
          </button>
        </AlertDescription>
      </Alert>
    </div>,
    document.body
  );
}
