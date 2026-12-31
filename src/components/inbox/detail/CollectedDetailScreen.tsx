import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react';
import { ChevronLeft, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DESTRUCTIVE_OUTLINE_CLASS } from '../../common/destructiveStyles';
import { FLUSH_PX_MASTER } from '../../../utils/safeArea';

interface Props {
  onBack: () => void;
  /** 削除不可の状態（例: 作品ファイル受信中）では呼び出し側が null を渡し、ボタンごと隠す */
  onDelete: (() => void) | null;
  /** 読み上げ用の名前。既定は採録の詳細 */
  label?: string;
  children: ReactNode;
}

/**
 * SP のマスター→ディテール導線（承認済みデザイン案 A）における採録詳細の全画面。
 * `CollectedList` の上に重ねて出す前提で `absolute inset-0` を取る。
 * 上部バーは「‹ 一覧」で戻る操作と削除、本文はスクロール領域として分離する。
 *
 * Esc も「‹ 一覧」と同じ。ただしキーを押した時点のフォーカスが詳細の外にあるとき（詳細の上に出た
 * 削除の確認などのダイアログの中）は反応しない。ダイアログも document で Esc を受けるので、ここで
 * 区別しないとダイアログと詳細が一緒に閉じる
 */
export function CollectedDetailScreen({ onBack, onDelete, label = '採録の詳細', children }: Props) {
  const sectionRef = useRef<HTMLElement>(null);
  const handleKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.isComposing) return;
    // 「今のフォーカス」ではなく「押した時点の対象」で見る。ダイアログは自分の Esc 処理で先に閉じて
    // フォーカスを詳細の中へ戻すため、今のフォーカスでは詳細の中に見えてしまう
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
      aria-label={label}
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
        {onDelete && (
          <Button
            type='button'
            variant='outline'
            size='icon'
            aria-label='この採録を削除'
            onClick={onDelete}
            className={`ml-auto ${DESTRUCTIVE_OUTLINE_CLASS}`}
          >
            <Trash2 size={16} />
          </Button>
        )}
      </div>
      <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 ${FLUSH_PX_MASTER}`}>
        {children}
      </div>
    </section>
  );
}
