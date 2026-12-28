import { User } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PeopleAvatar } from '@/components/people/PeopleAvatar';
import type { CreatorEntry } from '../../hooks/useCreatorForm';

interface Props {
  creators: CreatorEntry[];
  creatorTypes: { id: string; name: string }[];
  onRemove: (index: number) => void;
  disabledCreators?: CreatorEntry[];
  className?: string;
}

/**
 * 選択済みクレジットのアイコン。
 * `CreatorEntry` は iconPath を持たないため画像は出せないが、id が確定している人は
 * `PeopleAvatar` の頭文字表示にして、手入力（id なし）の汎用アイコンと区別する。
 */
function CreatorAvatar({
  creator,
  iconClassName
}: {
  creator: CreatorEntry;
  iconClassName?: string;
}) {
  if (creator.id === null) {
    return (
      <div className='size-8 rounded-full bg-muted border border-border shrink-0 flex items-center justify-center'>
        <User className={cn('size-4 text-muted-foreground', iconClassName)} />
      </div>
    );
  }
  return (
    <PeopleAvatar
      kind='creator'
      id={creator.id}
      name={creator.name}
      className='size-8 rounded-full border border-border text-xs'
    />
  );
}

/** 役割名 / 名前 + 識別テキスト。名前は単独要素に保つ（同名別人は識別テキストで見分ける） */
function CreatorLabel({
  creator,
  roleLabel,
  roleClassName
}: {
  creator: CreatorEntry;
  roleLabel: string;
  roleClassName?: string;
}) {
  return (
    <div className='flex flex-col min-w-0'>
      <span
        className={cn(
          'text-[10px] text-muted-foreground uppercase font-bold tracking-wider',
          roleClassName
        )}
      >
        {roleLabel}
      </span>
      <span className='flex items-baseline gap-1 min-w-0'>
        <span className='text-sm font-medium truncate'>{creator.name}</span>
        {creator.distinguishingText && (
          <span className='text-[10px] text-muted-foreground truncate'>
            {creator.distinguishingText}
          </span>
        )}
      </span>
    </div>
  );
}

export function CreatorSelectedPanel({
  creators,
  creatorTypes,
  onRemove,
  disabledCreators = [],
  className
}: Props) {
  const roleName = (roleId: string) => creatorTypes.find((t) => t.id === roleId)?.name ?? roleId;

  const isEmpty = creators.length === 0 && disabledCreators.length === 0;

  return (
    <div
      className={cn('flex flex-col h-64 bg-muted rounded-xl border border-border px-2', className)}
    >
      <div className='flex-1 overflow-y-auto pt-1 pb-2'>
        {isEmpty ? (
          <div className='h-full flex items-center justify-center text-sm text-muted-foreground'>
            クレジットなし
          </div>
        ) : (
          <ul className='space-y-0.5'>
            {disabledCreators.map((c, idx) => (
              <li
                key={`disabled-${idx}`}
                className='flex items-center gap-2.5 px-1 py-1.5 opacity-50 rounded-xl'
              >
                <CreatorAvatar creator={c} />
                <CreatorLabel creator={c} roleLabel={roleName(c.roleId)} />
              </li>
            ))}
            {creators.map((c, idx) => (
              <li
                key={idx}
                data-testid={`remove-creator-${idx}`}
                className='flex items-center gap-2.5 px-1 py-1.5 cursor-pointer hover:bg-destructive/10 hover:text-destructive rounded-xl group'
                onClick={() => onRemove(idx)}
              >
                <CreatorAvatar creator={c} iconClassName='group-hover:text-destructive/70' />
                <CreatorLabel
                  creator={c}
                  roleLabel={roleName(c.roleId)}
                  roleClassName='group-hover:text-destructive/70'
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
