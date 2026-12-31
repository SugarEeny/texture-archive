import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props {
  count: number;
  onClear: () => void;
  onSelectAll: () => void;
  /** 選んだタグへの操作 */
  children?: ReactNode;
}

/** 選択モードの帯。見出し行と差し替わる（`CollectedSelectionBar` と同じ作法。出たら × へフォーカス） */
export function TagSelectionBar({ count, onClear, onSelectAll, children }: Props) {
  const clearRef = useRef<HTMLButtonElement>(null);
  useEffect(() => clearRef.current?.focus(), []);
  return (
    <div className='flex h-10 items-center gap-3'>
      <Button
        ref={clearRef}
        type='button'
        variant='ghost'
        size='icon'
        aria-label='選択をやめる'
        onClick={onClear}
        className='shrink-0'
      >
        <X size={16} />
      </Button>
      <span className='shrink-0 text-sm font-medium tabular-nums'>
        {count.toLocaleString()} 件選択中
      </span>
      <div className='ml-auto flex items-center gap-2'>
        <Button type='button' variant='outline' size='sm' onClick={onSelectAll}>
          すべて選択
        </Button>
        {children}
      </div>
    </div>
  );
}
