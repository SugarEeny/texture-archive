import { Images } from 'lucide-react';
import { Button } from '../../ui/button';
import { cn } from '@/lib/utils';
import { FLOATING_CHIP, FLOATING_ICON } from '../floatingMenuStyles';

interface Props {
  onClick: () => void;
  title?: string;
}

/**
 * ギャラリーモーダルの起動チップ（画像・動画・文章共用）。
 * 右隣の `FloatingMenuButton` と同じ ghost Button に `FLOATING_CHIP` で文字ぶんの幅を足したもの。
 * 狭い浮遊パネル（コンテナ幅 28rem 未満）では文字を畳んで右と同じ 36px の正方形になる（名前は aria-label）
 */
export function ViewerFileChip({ onClick, title }: Props) {
  return (
    <Button
      variant='ghost'
      size='icon'
      title={title}
      aria-label={title ?? 'ギャラリー'}
      onClick={onClick}
      className={cn(FLOATING_CHIP, FLOATING_ICON)}
    >
      <Images className='size-5' />
      <span className='@max-md:hidden'>ギャラリー</span>
    </Button>
  );
}
