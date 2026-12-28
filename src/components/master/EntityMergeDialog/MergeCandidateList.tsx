import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { PeopleAvatar } from '@/components/people/PeopleAvatar';
import { PlatformProvisionalBadge } from '@/components/PlatformProvisionalBadge';
import { cn } from '@/lib/utils';
import { mergeCandidateSubtitle } from '@/utils/entityMerge';
import type { useEntityMergeDialog } from '@/hooks/useEntityMergeDialog';

type Props = Pick<
  ReturnType<typeof useEntityMergeDialog>,
  'kind' | 'searchText' | 'setSearchText' | 'rankedCandidates' | 'selectedToId' | 'selectTarget'
>;

/** シリーズの代表画像は表紙が絵柄なので、丸く抜くと見分けが付かなくなる（design_system.md §4 の例外） */
function avatarShapeClassName(kind: Props['kind']): string {
  // シリーズとプラットフォームのロゴは丸く切らない
  return kind === 'series' || kind === 'platform' ? 'rounded-sm' : 'rounded-full';
}

/**
 * 統合相手の候補リスト。検索欄 + 縦の候補一覧（`RadioGroup` で1件だけ選べる）。
 * 承認済みデザイン（統合モーダル 案B）の構造・配置を取り、色は design_system.md の
 * 状態規則（選択中 = `bg-primary-soft` + `text-primary`、それ以外は面を持たない）に従う。
 */
export function MergeCandidateList({
  kind,
  searchText,
  setSearchText,
  rankedCandidates,
  selectedToId,
  selectTarget
}: Props) {
  return (
    <div>
      <label className='mb-2 block text-xs font-medium text-muted-foreground'>相手を選ぶ</label>
      <div className='relative mb-2'>
        <Search
          aria-hidden='true'
          className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground'
        />
        <Input
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder='名前で検索'
          className='pl-8'
        />
      </div>

      {rankedCandidates.length === 0 ? (
        <p className='rounded-lg bg-muted px-3 py-6 text-center text-sm text-muted-foreground'>
          該当する候補がありません
        </p>
      ) : (
        <RadioGroup
          aria-label='統合する相手'
          value={selectedToId === null ? undefined : String(selectedToId)}
          onValueChange={(v) => selectTarget(Number(v))}
          className='max-h-[220px] gap-1 overflow-y-auto rounded-lg bg-muted p-1.5'
        >
          {rankedCandidates.map(({ entity }) => {
            const isSelected = entity.id === selectedToId;
            return (
              <label
                key={entity.id}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2',
                  isSelected ? 'bg-primary-soft' : 'hover:bg-accent'
                )}
              >
                <RadioGroupItem value={String(entity.id)} aria-label={entity.name} />
                <PeopleAvatar
                  kind={kind}
                  id={entity.id}
                  name={entity.name}
                  iconPath={entity.iconPath ?? null}
                  className={cn('size-7 text-xs', avatarShapeClassName(kind))}
                />
                <span className='min-w-0 flex-1'>
                  <span className='flex items-center gap-1.5'>
                    <span
                      className={cn(
                        'min-w-0 truncate text-sm',
                        isSelected && 'font-medium text-primary'
                      )}
                    >
                      {entity.name}
                    </span>
                    {entity.provisional && <PlatformProvisionalBadge className='h-5' />}
                  </span>
                  <span className='block text-xs text-muted-foreground'>
                    {mergeCandidateSubtitle(entity.distinguishingText, entity.usageCount)}
                  </span>
                </span>
              </label>
            );
          })}
        </RadioGroup>
      )}
    </div>
  );
}
