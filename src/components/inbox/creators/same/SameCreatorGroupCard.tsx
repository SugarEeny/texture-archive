import { Link2 } from 'lucide-react';
import { PeopleAvatar } from '@/components/people/PeopleAvatar';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type {
  SameCreatorDto,
  SameCreatorGroupDto,
  SameCreatorReason
} from '@/services/api/inboxSameCreatorsApi';

interface Props {
  group: SameCreatorGroupDto;
  busy: boolean;
  onSeparate: () => void;
  onMerge: () => void;
}

const reasonText = (reason: SameCreatorReason) =>
  reason.basis === 'link'
    ? '互いのプロフィールにリンクがあります'
    : `${reason.fromPlatform} のプロフィールが、${reason.toPlatform} のアカウントを本人としています`;

function CreatorLine({ creator }: { creator: SameCreatorDto }) {
  const { id, name, distinguishingText, iconPath, usageCount, accounts } = creator;
  return (
    <div className='flex items-start gap-3'>
      <PeopleAvatar
        kind='creator'
        id={id}
        name={name}
        iconPath={iconPath}
        className='size-8 rounded-full text-xs'
      />
      <div className='min-w-0 flex-1 space-y-1'>
        <div className='flex items-start gap-2'>
          <p className='min-w-0 flex-1 text-sm font-semibold wrap-anywhere'>
            {name}
            {distinguishingText && (
              <span className='ml-2 text-xs font-medium text-muted-foreground'>
                {distinguishingText}
              </span>
            )}
          </p>
          <span className='shrink-0 text-xs leading-5 font-medium text-muted-foreground'>
            作品 {usageCount.toLocaleString()} 件
          </span>
        </div>
        <div className='flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium'>
          {accounts.map(({ platformName, externalId, evidence }) => (
            <span
              key={`${platformName} ${externalId}`}
              className={cn(
                'inline-flex min-w-0 items-center gap-1',
                evidence ? 'font-semibold' : 'text-muted-foreground'
              )}
            >
              {evidence && <Link2 aria-label='手がかり' className='size-3.5 shrink-0' />}
              <span className='min-w-0 wrap-anywhere'>{`${platformName} ${externalId}`}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 同じ人かもしれない 1 組。3 人以上でも統合は 2 人ずつで、残りは取り直した一覧にもう一度出る */
export function SameCreatorGroupCard({ group, busy, onSeparate, onMerge }: Props) {
  const { creators, reasons } = group;
  const isPair = creators.length === 2;
  return (
    <div className='px-4 pt-3'>
      <div
        role='group'
        aria-label={creators.map(({ name }) => name).join('・')}
        className='flex flex-col gap-3 rounded-xl border border-border p-3'
      >
        <div className='flex items-start gap-2'>
          <Link2 aria-hidden className='mt-px size-3.5 shrink-0 text-muted-foreground' />
          <div className='min-w-0 flex-1 text-xs font-medium'>
            {reasons.map((reason) => (
              <p key={reasonText(reason)}>{reasonText(reason)}</p>
            ))}
          </div>
        </div>
        <div className='flex flex-col gap-3 border-y border-border py-3'>
          {creators.map((creator) => (
            <CreatorLine key={creator.id} creator={creator} />
          ))}
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          {!isPair && (
            <p className='text-xs font-medium text-muted-foreground'>
              2 人ずつ統合します。残りはもう一度出ます
            </p>
          )}
          <div className='ml-auto flex items-center gap-2'>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              disabled={busy}
              onClick={onSeparate}
              className='text-xs max-lg:h-10'
            >
              {isPair ? '別の人' : '全員別の人'}
            </Button>
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={busy}
              onClick={onMerge}
              className='text-xs max-lg:h-10'
            >
              統合する
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
