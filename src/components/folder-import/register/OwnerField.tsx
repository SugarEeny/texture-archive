import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  OWNER_KIND_LABELS,
  resolveOwner,
  suggestOwners,
  type OwnerDraft,
  type OwnerKind,
  type OwnerOption
} from '@/utils/folderImport/newOwnerDraft';
import { ChoiceChips } from '../ChoiceChips';

interface Props {
  count: number;
  draft: OwnerDraft;
  onChange: (draft: OwnerDraft) => void;
  options: OwnerOption[] | null;
  error: string | null;
  /** サークルを選べるのは、購入の作品だけのとき */
  canUsePublisher: boolean;
}

/** 選んだ作品すべてに付ける持ち主。名前で探すか、新しい名前を入れる */
export function OwnerField({ count, draft, onChange, options, error, canUsePublisher }: Props) {
  const { kind, name } = draft;
  const kinds: OwnerKind[] = canUsePublisher
    ? ['publisher', 'author', 'unknown']
    : ['author', 'unknown'];
  const suggestions = suggestOwners(options ?? [], draft);
  const { owner, note } = resolveOwner(draft, options);
  const isNew = owner !== null && owner.kind !== 'unknown' && owner.id === null;

  return (
    <div className='flex flex-col gap-2'>
      <ChoiceChips
        label={count === 1 ? '持ち主' : `持ち主（${count.toLocaleString()} 件すべてに設定）`}
        value={kind}
        options={kinds.map((value) => ({ value, label: OWNER_KIND_LABELS[value] }))}
        onChange={(next) => onChange({ kind: next, name: '', pickedId: null })}
      />
      {!canUsePublisher && (
        <p className='text-xs font-medium text-muted-foreground'>
          サークルを持ち主にできるのは購入の作品だけです
        </p>
      )}
      {kind !== 'unknown' && (
        <Input
          value={name}
          onChange={(e) => onChange({ kind, name: e.target.value, pickedId: null })}
          placeholder={`${OWNER_KIND_LABELS[kind]}の名前`}
          aria-label={`${OWNER_KIND_LABELS[kind]}の名前`}
          autoComplete='off'
        />
      )}
      {suggestions.length > 0 && (
        <ul aria-label='名前の候補' className='rounded-xl border border-border p-1'>
          {suggestions.map((option) => (
            <li key={option.id}>
              <button
                type='button'
                onClick={() => onChange({ kind, name: option.name, pickedId: option.id })}
                className='flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-accent max-lg:h-10'
              >
                <span className='min-w-0 flex-1 truncate'>{option.name}</span>
                <span className='shrink-0 text-xs font-medium tabular-nums text-muted-foreground'>
                  {option.usageCount.toLocaleString()} 作品
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p
        role='status'
        className={cn('text-xs font-medium', isNew ? 'text-success' : 'text-muted-foreground')}
      >
        {note}
      </p>
      {error !== null && <p className='text-xs font-medium text-destructive'>{error}</p>}
    </div>
  );
}
