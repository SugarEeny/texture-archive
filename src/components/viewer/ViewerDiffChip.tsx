import { Layers } from 'lucide-react';
import { Button } from '../ui/button';
import { cn } from '@/lib/utils';
import { FLOATING_CHIP, FLOATING_ICON } from './floatingMenuStyles';

interface Props {
  count: number;
  index: number;
  /** 帯が開いているか。面で示すだけで文言は変えない */
  active: boolean;
  onClick: () => void;
}

/**
 * フィルムストリップ（差分グループの帯）の開閉チップ。
 * 右隣の `FloatingMenuButton` と同じ ghost Button に `FLOATING_CHIP` で文字ぶんの幅を足したもの
 * （`ViewerFileChip` と同型）。文言は開閉に関わらず「差分 N / M」で幅が動かない（帯の見出しはこのチップが兼ねる）。
 * active の面は同じ Button のホバーと同じ `bg-accent`（選択色 `bg-primary-soft` だと浮遊パネルの中で 1 つだけ色が立つ）。
 * 狭い浮遊パネル（コンテナ幅 28rem 未満）では「差分」の文字を畳んでアイコン + 数字だけにする
 * （SP でチップが 2 行に折れてパネル全体が崩れた）。名前は aria-label で保つ
 */
export function ViewerDiffChip({ count, index, active, onClick }: Props) {
  return (
    <Button
      variant='ghost'
      size='icon'
      onClick={onClick}
      aria-pressed={active}
      aria-label={`差分 ${index} / ${count}`}
      className={cn(FLOATING_CHIP, FLOATING_ICON, active && 'bg-accent dark:bg-accent/50')}
    >
      <Layers className='size-5' />
      <span>
        <span className='@max-md:hidden'>差分 </span>
        {index} / {count}
      </span>
    </Button>
  );
}
