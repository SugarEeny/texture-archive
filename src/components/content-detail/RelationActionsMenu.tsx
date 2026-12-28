import { MoreVertical, Pencil, Replace, Unlink } from 'lucide-react';
import { Button } from '../ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem
} from '../ui/dropdown-menu';
import type { ContentRelationDto } from '../../types/contentRelation';

/** 行ごとの操作。管理者でなければ渡さない（メニューそのものが出ない） */
export interface RelationRowActions {
  onEdit: (relation: ContentRelationDto) => void;
  onReplace: (relation: ContentRelationDto) => void;
  onRemove: (relation: ContentRelationDto) => void;
}

export function RelationActionsMenu({
  relation,
  actions
}: {
  relation: ContentRelationDto;
  actions: RelationRowActions;
}) {
  const title = relation.work ? relation.work.title : relation.external.title;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant='ghost'
          size='icon-sm'
          className='shrink-0 rounded-full'
          aria-label={`「${title}」の関連付けの操作`}
        >
          <MoreVertical className='size-4' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <DropdownMenuItem onSelect={() => actions.onEdit(relation)}>
          <Pencil className='size-4' />
          編集
        </DropdownMenuItem>
        {relation.external && (
          <DropdownMenuItem onSelect={() => actions.onReplace(relation)}>
            <Replace className='size-4' />
            登録済みの作品に置き換える
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => actions.onRemove(relation)}>
          <Unlink className='size-4' />
          解除
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
