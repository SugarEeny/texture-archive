import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpDown } from 'lucide-react';
import type { ViewerDirection, ViewerPageMode } from '../../types/viewer';

interface Props {
  direction: ViewerDirection;
  pageMode?: ViewerPageMode;
  visible: boolean;
}

export function ViewerDirectionIndicator({ direction, pageMode, visible }: Props) {
  const isTtb = direction === 'ttb';
  const isScrollMode = isTtb && pageMode === 'scroll';
  const Icon = isTtb
    ? isScrollMode
      ? ArrowUpDown
      : ArrowDown
    : direction === 'rtl'
      ? ArrowLeft
      : ArrowRight;
  const label = isTtb
    ? isScrollMode
      ? '縦スクロール'
      : '縦めくり'
    : direction === 'rtl'
      ? '右綴じ'
      : '左綴じ';
  return (
    <div className='absolute inset-0 flex items-center justify-center pointer-events-none z-40'>
      <div
        className={`rounded-xl bg-on-art-scrim px-6 py-4 text-on-art-fg flex flex-col items-center gap-2 transition-opacity duration-500 ${visible ? 'opacity-100' : 'opacity-0'}`}
      >
        <Icon className='size-8' />
        <span className='text-sm'>{label}</span>
      </div>
    </div>
  );
}
