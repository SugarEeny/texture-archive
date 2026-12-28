import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface Props {
  left: React.ReactNode;
  right: React.ReactNode;
  /** 600px 未満のタブ切替に出る左の見出し。既定はタグ選択（初出の用途）の文言 */
  leftLabel?: string;
  rightLabel: string;
  rightCount: number;
}

export function PanelSliderLayout({
  left,
  right,
  leftLabel = '候補',
  rightLabel,
  rightCount
}: Props) {
  const [activeSide, setActiveSide] = useState<'left' | 'right'>('left');

  return (
    <div>
      {/* トグルヘッダー: 600px未満でのみ表示 */}
      <div className='@[600px]:hidden flex gap-2 mb-2'>
        <Button
          type='button'
          size='sm'
          variant={activeSide === 'left' ? 'default' : 'outline'}
          onClick={() => setActiveSide('left')}
        >
          {leftLabel}
        </Button>
        <Button
          type='button'
          size='sm'
          variant={activeSide === 'right' ? 'default' : 'outline'}
          onClick={() => setActiveSide('right')}
          className='flex items-center gap-1.5'
        >
          {rightLabel}
          {rightCount > 0 && (
            <Badge variant='secondary' className='h-4 px-1 text-xs'>
              {rightCount}
            </Badge>
          )}
        </Button>
      </div>

      {/* パネルコンテナ */}
      <div className='flex items-stretch gap-3'>
        {/* 左パネル */}
        <div className={cn('flex-1 min-w-0', activeSide === 'right' && '@max-[600px]:hidden')}>
          {left}
        </div>

        {/* ChevronRight: 600px以上でのみ表示 */}
        <div
          className='@max-[600px]:hidden flex items-center self-center'
          data-testid='panel-slider-arrow'
        >
          <ChevronRight className='w-5 h-5 text-muted-foreground' />
        </div>

        {/* 右パネル */}
        <div className={cn('flex-1 min-w-0', activeSide === 'left' && '@max-[600px]:hidden')}>
          {right}
        </div>
      </div>
    </div>
  );
}
