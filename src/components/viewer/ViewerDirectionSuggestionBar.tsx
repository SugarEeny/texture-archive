import { X } from 'lucide-react';
import type { useDirectionOnOpen } from '../../hooks/viewer/useDirectionOnOpen';

interface Props {
  /** useDirectionOnOpen の戻り値そのもの（orch.directionOnOpen）。この帯だけの専用フックは持たない */
  directionOnOpen: ReturnType<typeof useDirectionOnOpen>;
}

const DIRECTION_LABEL: Record<'rtl' | 'ltr', string> = {
  rtl: 'この作品は右綴じです',
  ltr: 'この作品は左綴じです'
};

/**
 * 作品を開いた時、ユーザー設定と作品の綴じ方向が食い違う場合だけ出す提案の帯。
 * 読書を妨げないよう UnifiedModal（backdrop z-60 / カード z-70）より背面の z-50 に置き、
 * autoFocus はしない（フォーカスを奪ってキー操作を阻害しないため）。
 */
export function ViewerDirectionSuggestionBar({ directionOnOpen }: Props) {
  const { suggestion, acceptOnce, acceptForSession, acceptAlways, dismiss } = directionOnOpen;
  if (!suggestion) return null;

  return (
    <div
      role='status'
      // ヘッダー（ViewerFloatingTopBar: top-[calc(1.5rem+var(--viewer-safe-top))] + 高さ約4rem）の
      // 下に見えるよう、6.5rem を確保する
      className='fixed left-1/2 top-[calc(6.5rem+var(--viewer-safe-top))] z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-xl border border-border bg-card p-3 text-sm shadow-overlay'
    >
      <div className='flex items-start justify-between gap-2'>
        <p className='flex-1'>{DIRECTION_LABEL[suggestion.direction]}</p>
        <button
          type='button'
          aria-label='閉じる'
          onClick={dismiss}
          className='shrink-0 rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground'
        >
          <X className='size-4' />
        </button>
      </div>
      <div className='mt-2 flex flex-wrap gap-2'>
        <button
          type='button'
          onClick={acceptOnce}
          className='rounded-lg px-2 py-1 font-medium text-primary hover:bg-accent'
        >
          今回だけ
        </button>
        <button
          type='button'
          onClick={acceptForSession}
          className='rounded-lg px-2 py-1 hover:bg-accent'
        >
          ビューアを閉じるまで
        </button>
        <button
          type='button'
          onClick={acceptAlways}
          className='rounded-lg px-2 py-1 hover:bg-accent'
        >
          常に作品を優先
        </button>
      </div>
    </div>
  );
}
