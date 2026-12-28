import { ArrowUp } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  /** 表示するか。false のときは透明かつクリック不可（DOM からは外さずフェードさせる） */
  visible: boolean;
  onClick: () => void;
  className?: string;
}

/**
 * 一覧の右下に浮かぶ「先頭に戻る」ボタン。スクロール手段は持たない純粋な表示コンポーネントで、
 * 実際の移動は呼び出し側（Virtuoso の scrollToIndex 等）が onClick で行う。
 * position: fixed で画面の右端に寄せる（一覧は max-w-6xl の列に収まるため、absolute だと
 * カードに重なってしまう。fixed なら PC ではその外側の余白に置ける。列と画面幅がほぼ
 * 等しい狭い画面では従来どおり一覧の上に重なる）。
 */
export function ScrollTopButton({ visible, onClick, className }: Props) {
  return (
    <button
      type='button'
      aria-label='先頭に戻る'
      onClick={onClick}
      className={cn(
        'fixed right-[max(1rem,env(safe-area-inset-right))]',
        // ボトムタブバー（スマホのみ・fixed）の上に載せる。バーが無い環境では変数が 0px
        'bottom-[calc(max(1rem,env(safe-area-inset-bottom))+var(--ta-bottom-nav-h,0px))] z-10',
        'flex size-10 items-center justify-center rounded-full',
        'border border-border bg-card text-muted-foreground shadow-overlay',
        'transition-opacity hover:bg-accent hover:text-foreground',
        visible ? 'opacity-100' : 'pointer-events-none opacity-0',
        className
      )}
    >
      <ArrowUp size={18} />
    </button>
  );
}
