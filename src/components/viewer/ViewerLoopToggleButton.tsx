/**
 * 動画・音声ビューアー共用の A-B 区間リピート切替ボタン。
 * off（未使用）→ armed（A だけ打った）→ looping（A-B 確定）→ off の3状態を
 * 色だけで示す（アクセントは面・警告は枠。docs/design_system.md §1.4/§6）。
 * `compact`（動画のスマホ横画面）はアイコンのみにして幅を詰める（第13段で追加）。
 */
import { Repeat } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { LoopPhase } from '../../utils/loopRange';
import { FLOATING_HOVER, FLOATING_ICON } from './floatingMenuStyles';

interface Props {
  phase: LoopPhase;
  onClick: () => void;
  /** floating = 浮遊操作バーの中（既定） / surface = 不透明な面の上（音声ビューアー） */
  tone?: 'floating' | 'surface';
  /** true: 「A-B」文字を出さずアイコンのみにする（動画 compact 用。既定はラベル付き） */
  compact?: boolean;
  className?: string;
}

const ARIA_LABEL: Record<LoopPhase, string> = {
  off: 'A 点を打つ',
  armed: 'B 点を打つ',
  looping: 'ループを解除'
};

/** A-B ボタン。ラベルは常に「A-B」（compact ではアイコンのみ）、状態は色と aria-label で示す */
export function ViewerLoopToggleButton({
  phase,
  onClick,
  tone = 'floating',
  compact = false,
  className
}: Props) {
  return (
    <button
      type='button'
      onClick={onClick}
      aria-label={ARIA_LABEL[phase]}
      title={ARIA_LABEL[phase]}
      className={cn(
        'inline-flex items-center justify-center gap-1 rounded-lg font-medium transition-colors',
        compact ? 'size-9' : 'h-8 px-2.5 text-xs',
        phase === 'looping' && 'bg-primary-soft text-primary',
        phase === 'armed' && 'border border-warning text-warning',
        phase === 'off' &&
          (tone === 'surface'
            ? 'text-foreground hover:bg-accent'
            : `${FLOATING_ICON} ${FLOATING_HOVER}`),
        className
      )}
    >
      {compact ? (
        <Repeat className='size-5' />
      ) : (
        <>
          {phase === 'looping' && <Repeat className='size-3.5' />}
          <span>A-B</span>
        </>
      )}
    </button>
  );
}
