import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FLUSH_PX_MASTER } from '../../../utils/safeArea';

interface Props {
  /** 上部バーに出す支払先の名前 */
  title: string;
  onBack: () => void;
  /** region の名前。既定は「支払先の詳細」 */
  ariaLabel?: string;
  children: ReactNode;
}

/**
 * SP のマスター→ディテール導線における支払先の詳細の全画面（承認済みデザイン `A_Pane_SP`）。
 * 支払先の一覧の上に重ねる前提で `absolute inset-0` を取る。上部バーは「‹ 一覧」と支払先名、
 * 本文はスクロール領域。下端に固定の「すべて確定」の帯は本文（`CreatorDetailPanel`）の中の
 * `ConfirmAllBar`（sticky）が担い、帯が本文を隠さない（流れの中の最後の要素なので本文の下に余白ができる）。
 *
 * Esc も「‹ 一覧」と同じ。ただし押した時点の対象が詳細の外（上に出たダイアログ等）にあるときは反応しない
 * （`CollectedDetailScreen` と同じ理由。ダイアログも document で Esc を受けるため）。
 */
export function PayeeDetailScreen({ title, onBack, ariaLabel = '支払先の詳細', children }: Props) {
  const sectionRef = useRef<HTMLElement>(null);
  const handleKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.isComposing) return;
    const target = e.target instanceof Node ? e.target : null;
    const focusIsFree = target === null || target === document.body || target === document;
    if (!focusIsFree && !sectionRef.current?.contains(target)) return;
    onBack();
  });
  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <section
      ref={sectionRef}
      aria-label={ariaLabel}
      className='absolute inset-0 z-10 flex flex-col bg-background'
    >
      <div className='flex h-13 shrink-0 items-center gap-2 border-b border-border px-3'>
        <Button
          type='button'
          variant='ghost'
          aria-label='一覧へ戻る'
          onClick={onBack}
          className='h-9 gap-1 px-2'
        >
          <ChevronLeft size={20} />
          一覧
        </Button>
        <span className='min-w-0 flex-1 truncate text-sm font-semibold'>{title}</span>
      </div>
      <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain pt-4 ${FLUSH_PX_MASTER}`}>
        {children}
      </div>
    </section>
  );
}
