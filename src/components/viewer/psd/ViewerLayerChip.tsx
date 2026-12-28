/**
 * 下部パネルの「レイヤー」チップ（psd ページのレイヤー帯の開閉）。
 * `ViewerDiffChip` / `list/ViewerFileChip` と同じ形（ghost Button に `FLOATING_CHIP` で
 * 文字ぶんの幅を足したもの）。active（帯が開いている）の面は同じ Button のホバーと同じ
 * `bg-accent`（`ViewerDiffChip` と同じ理由 — 選択色 `bg-primary-soft` だと浮遊パネルの中で
 * 1つだけ色が立つ）。狭い浮遊パネル（コンテナ幅 28rem 未満）では「レイヤー」の文字を畳んで
 * アイコンだけの正方形にする（名前は aria-label で保つ）
 */
import { FolderTree } from 'lucide-react';
import { Button } from '../../ui/button';
import { cn } from '@/lib/utils';
import { FLOATING_CHIP, FLOATING_ICON } from '../floatingMenuStyles';

interface Props {
  /** 帯が開いているか。面で示すだけで文言は変えない */
  active: boolean;
  onClick: () => void;
}

export function ViewerLayerChip({ active, onClick }: Props) {
  return (
    <Button
      variant='ghost'
      size='icon'
      onClick={onClick}
      aria-pressed={active}
      aria-label='レイヤー'
      className={cn(FLOATING_CHIP, FLOATING_ICON, active && 'bg-accent dark:bg-accent/50')}
    >
      <FolderTree className='size-5' />
      <span className='@max-md:hidden'>レイヤー</span>
    </Button>
  );
}
