import type { ComponentProps, ReactNode } from 'react';
import { SquareCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import type { PlatformOption } from '../../../utils/payments/payeeFilter';
import { FilterSegment } from '../../master/filter/FilterSegment';
import { InboxFilterButton } from '../InboxFilterButton';
import { FilterEyebrow, InboxFilterDrawerShell } from '../InboxFilterDrawerShell';
import { InboxSearchInput } from '../InboxSearchInput';

const ALL = 'all';

interface Props {
  search: ComponentProps<typeof InboxSearchInput>;
  platforms: readonly PlatformOption[];
  /** null は全サイト */
  platformId: number | null;
  onPlatformChange: (id: number | null) => void;
  bracketOnly: boolean;
  onBracketOnlyChange: (bracketOnly: boolean) => void;
  onFilterReset: () => void;
  /** 絞り込みドロワーの主ボタンに出す件数 */
  shownCount: number;
  hidden: boolean;
  onHiddenChange: (hidden: boolean) => void;
  pendingCount: number;
  hiddenCount: number;
  /** 選べる行が無ければ null */
  onSelectMode: (() => void) | null;
  /** 選択モード中の帯。あれば見出し行と差し替わる */
  selectBar: ReactNode;
}

/** タグの取り込みの見出し行: 見出し（SP は読み上げだけ）・検索・絞り込み・未登録 / 出さない・選択 */
export function TagInboxHeaderBar({
  search,
  platforms,
  platformId,
  onPlatformChange,
  bracketOnly,
  onBracketOnlyChange,
  onFilterReset,
  shownCount,
  hidden,
  onHiddenChange,
  pendingCount,
  hiddenCount,
  onSelectMode,
  selectBar
}: Props) {
  if (selectBar) return selectBar;
  return (
    <div className='flex flex-wrap items-center gap-x-4 gap-y-3 lg:min-h-10'>
      <h1 className='text-xl font-bold tracking-[-0.01em] max-lg:sr-only'>タグの取り込み</h1>
      <div className='@container flex min-w-0 items-center gap-2 max-lg:basis-full lg:w-80'>
        <InboxSearchInput {...search} className='flex-1' />
        <InboxFilterButton
          count={(platformId === null ? 0 : 1) + (bracketOnly ? 1 : 0)}
          renderDrawer={(open, onOpenChange) => (
            <InboxFilterDrawerShell
              open={open}
              onOpenChange={onOpenChange}
              onReset={onFilterReset}
              showLabel={`${shownCount.toLocaleString()} 件を表示`}
            >
              <div>
                <FilterEyebrow>サイト</FilterEyebrow>
                <Select
                  value={platformId === null ? ALL : String(platformId)}
                  onValueChange={(v) => onPlatformChange(v === ALL ? null : Number(v))}
                >
                  <SelectTrigger aria-label='サイト' className='w-full bg-card'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className='z-[80]'>
                    <SelectItem value={ALL}>すべて</SelectItem>
                    {platforms.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <FilterEyebrow>名前</FilterEyebrow>
                <FilterSegment
                  label='名前'
                  options={[
                    { value: null, label: 'すべて' },
                    { value: 'bracket', label: '括弧つきだけ' }
                  ]}
                  value={bracketOnly ? 'bracket' : null}
                  onChange={(value) => onBracketOnlyChange(value === 'bracket')}
                  fill
                />
              </div>
            </InboxFilterDrawerShell>
          )}
        />
      </div>
      <FilterSegment
        label='表示するタグ'
        options={[
          { value: 'pending', label: `未登録 ${pendingCount.toLocaleString()}` },
          { value: 'hidden', label: `出さない ${hiddenCount.toLocaleString()}` }
        ]}
        value={hidden ? 'hidden' : 'pending'}
        onChange={(value) => onHiddenChange(value === 'hidden')}
      />
      {onSelectMode && (
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='ml-auto shrink-0'
          onClick={onSelectMode}
        >
          <SquareCheck size={14} />
          選択
        </Button>
      )}
    </div>
  );
}
