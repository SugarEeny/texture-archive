import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { cn } from '@/lib/utils';

interface Props {
  message: string | null;
  onDismiss: () => void;
}

/** 画面上部にフロート表示する成功バナー。message が null になっても 300ms は表示を維持する */
export function SuccessBanner({ message, onDismiss }: Props) {
  const [isVisible, setIsVisible] = useState(false);
  const [displayed, setDisplayed] = useState<string | null>(null);

  useEffect(() => {
    if (message) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- フェードアウト維持のためのタイマー状態機械
      setDisplayed(message);
      setIsVisible(true);
    } else {
      setIsVisible(false);
      const timer = setTimeout(() => setDisplayed(null), 300);
      return () => clearTimeout(timer);
    }
  }, [message]);

  if (!displayed) return null;

  return createPortal(
    <div
      className={cn(
        'fixed top-20 left-1/2 -translate-x-1/2 z-1001 w-full max-w-xl px-4',
        'transition-all duration-300',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2'
      )}
    >
      <Alert className='rounded-xl'>
        <CheckCircle2 />
        <AlertDescription className='flex items-center justify-between'>
          <span>{displayed}</span>
          <button
            type='button'
            aria-label='閉じる'
            className='text-foreground/70 hover:text-foreground ml-4'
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
