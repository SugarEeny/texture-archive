import { useRef } from 'react';
import { SelectItem } from '@/components/ui/select';
import { InboxFilterDrawerShell, FilterEyebrow } from './InboxFilterDrawerShell';
import { ClearableSelect } from '../common/ClearableSelect';
import { CollectedOptionList, type CollectedOption } from './CollectedOptionList';
import { resetFilters, sortLabel, statusLabel } from '../../utils/collected/collectedFilterSummary';
import type { CollectedListFilters, CollectedStatus } from '../../hooks/inbox/useCollectedList';
import type { CollectedCounts, CollectedSort } from '../../services/api/inboxApi';

export interface CollectedFilterDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: CollectedListFilters;
  onChange: (next: CollectedListFilters) => void;
  /** 状態ごとの件数（status を無視した母集団） */
  counts: CollectedCounts;
  /** `useMasterData().platforms`。絞り込みは API と同じく名前で送る */
  platforms: readonly { id: string; name: string }[];
  /** 今の条件での総件数（「N 件を表示」） */
  total: number;
  loading: boolean;
}

const STATUSES: CollectedStatus[] = ['all', 'unlinked', 'linked', 'broken'];
const SORTS: CollectedSort[] = ['collected_desc', 'collected_asc', 'title_asc'];

const SORT_OPTIONS: CollectedOption<CollectedSort>[] = SORTS.map((value) => ({
  value,
  label: sortLabel(value)
}));

/**
 * 採録一覧の絞り込みドロワー（PC は右ドロワー、SP はボトムシート。切り替えは CSS の lg）。
 * 選んだ時点で即反映する。「N 件を表示」は閉じるだけ
 */
export function CollectedFilterDrawer({
  open,
  onOpenChange,
  filters,
  onChange,
  counts,
  platforms,
  total,
  loading
}: CollectedFilterDrawerProps) {
  const statusRef = useRef<HTMLDivElement>(null);
  const statusOptions: CollectedOption<CollectedStatus>[] = STATUSES.map((value) => ({
    value,
    label: statusLabel(value),
    count: counts[value]
  }));

  return (
    <InboxFilterDrawerShell
      open={open}
      onOpenChange={onOpenChange}
      onReset={() => onChange(resetFilters(filters))}
      showLabel={loading ? '結果を表示' : `${total} 件を表示`}
      onOpenAutoFocus={(e) => {
        // 選択中の状態 radio へ（既定の「先頭の要素」ではなく）。ページ側の radio を拾わないよう状態欄の中で探す
        const checked = statusRef.current?.querySelector<HTMLElement>(
          '[role="radio"][aria-checked="true"]'
        );
        if (!checked) return;
        e.preventDefault();
        checked.focus();
      }}
    >
      <div ref={statusRef}>
        <FilterEyebrow>状態</FilterEyebrow>
        <CollectedOptionList
          aria-label='状態'
          value={filters.status}
          options={statusOptions}
          onChange={(status) => onChange({ ...filters, status })}
        />
      </div>
      <div>
        <FilterEyebrow>プラットフォーム</FilterEyebrow>
        <ClearableSelect
          value={filters.platform}
          onValueChange={(v) => onChange({ ...filters, platform: v })}
          onClear={() => onChange({ ...filters, platform: '' })}
          placeholder='すべてのプラットフォーム'
          triggerAriaLabel='プラットフォーム'
          clearAriaLabel='プラットフォームの絞り込みを解除'
          triggerClassName='w-full bg-card'
          contentClassName='z-[80]'
        >
          {platforms.map((p) => (
            <SelectItem key={p.id} value={p.name}>
              {p.name}
            </SelectItem>
          ))}
        </ClearableSelect>
      </div>
      <div>
        <FilterEyebrow>並び順</FilterEyebrow>
        <CollectedOptionList
          aria-label='並び順'
          value={filters.sort}
          options={SORT_OPTIONS}
          onChange={(sort) => onChange({ ...filters, sort })}
        />
      </div>
    </InboxFilterDrawerShell>
  );
}
