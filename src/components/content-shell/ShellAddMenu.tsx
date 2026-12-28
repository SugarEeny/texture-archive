import { FileText, Layers, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';

interface Props {
  onAddVariant: () => void;
  onAddArticle: () => void;
}

function MenuText({ title, description }: { title: string; description: string }) {
  return (
    <span className='flex flex-col'>
      <span className='text-sm font-medium'>{title}</span>
      <span className='text-xs text-muted-foreground'>{description}</span>
    </span>
  );
}

/** タブ行の「+」。差分（ファイルを持つ別版）か記事（.md 1 件）を足す */
export function ShellAddMenu({ onAddVariant, onAddArticle }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type='button' variant='ghost' size='icon' aria-label='追加' title='追加'>
          <Plus className='size-4' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-62'>
        <DropdownMenuItem className='items-start gap-2' onSelect={onAddVariant}>
          <Layers className='mt-0.5 size-4 shrink-0' />
          <MenuText title='差分を追加' description='ファイルを持つ別版。フォームを持つ' />
        </DropdownMenuItem>
        <DropdownMenuItem className='items-start gap-2' onSelect={onAddArticle}>
          <FileText className='mt-0.5 size-4 shrink-0' />
          <MenuText title='記事を追加' description='Markdown で書く文章（.md 1 件）' />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
