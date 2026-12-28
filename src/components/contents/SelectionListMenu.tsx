import { ListChecks } from 'lucide-react';
import { Button } from '../ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent
} from '@/components/ui/dropdown-menu';
import { useContentSelectionCtx } from '../../contexts/ContentSelectionContext';
import { ContentListDropdownItems } from './ContentListDropdownItems';

/**
 * 選択モードバーからの一括リスト追加。
 * 追加後も選択は解除しない（続けて別のリストにも入れられるように）。
 */
export function SelectionListMenu() {
  const { selectedIds } = useContentSelectionCtx();
  const contentIds = [...selectedIds].map(Number).filter(Number.isFinite);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant='outline' size='sm' aria-label='マイリストに追加' className='gap-1.5'>
          <ListChecks size={14} />
          <span className='hidden sm:inline'>マイリスト</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <ContentListDropdownItems contentIds={contentIds} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
