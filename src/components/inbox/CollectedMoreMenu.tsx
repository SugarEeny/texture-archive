import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';

interface Props {
  onSelect: () => void;
  onApply: () => void;
}

/**
 * SP の見出し行の「⋯」。PC では並ぶ「選択」「一括反映」をここへ畳む。
 * 一括反映の遷移は親が行う（現行の InboxPage のボタンに非活性の条件は無い）
 */
export function CollectedMoreMenu({ onSelect, onApply }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type='button' variant='ghost' size='icon' aria-label='その他の操作'>
          <MoreHorizontal size={16} aria-hidden='true' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <DropdownMenuItem onSelect={onSelect}>選択</DropdownMenuItem>
        <DropdownMenuItem onSelect={onApply}>一括反映</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
