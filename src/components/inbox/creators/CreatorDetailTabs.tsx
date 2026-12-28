import { useState, type ReactNode } from 'react';
import { TabChip } from '../../common/TabChip';
import type { CreatorTab } from '../../../utils/creators/creatorInboxFilter';

const TABS: ReadonlyArray<{ tab: CreatorTab; label: string }> = [
  { tab: 'profile', label: 'プロフィール' },
  { tab: 'plans', label: 'プラン' },
  { tab: 'payments', label: '決済' }
];

interface Props {
  tab: CreatorTab;
  onTabChange: (tab: CreatorTab) => void;
  /** タブごとの未処理件数（バッジ。0 なら出さない）。`profilePending` / `plansPending` / `paymentsPending` */
  pending: Record<CreatorTab, number>;
  panels: Record<CreatorTab, ReactNode>;
}

function PendingBadge({ n }: { n: number }) {
  return (
    <span className='inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-warning px-1.5 text-[11px] font-medium leading-none tabular-nums text-warning'>
      {n}
    </span>
  );
}

/**
 * 詳細の「プロフィール / プラン / 決済」タブ（常に 3 つ）。TabChip + role=tablist（`CollectedDetailTabs` と同じ作り）。
 * 選択は親が持つ（制御）。パネルは**初めて開くまで描かず**、開いた後は隠すだけ
 * （決済の案・下書きや比較表を、タブを行き来しても保つ）。バッジは未処理件数を warning の枠で示す。
 */
export function CreatorDetailTabs({ tab, onTabChange, pending, panels }: Props) {
  // 開いたことのあるタブ。レンダー中に同期する（effect にしない: InboxSearchInput と同じ作法）
  const [seen, setSeen] = useState<ReadonlySet<CreatorTab>>(() => new Set([tab]));
  if (!seen.has(tab)) setSeen(new Set(seen).add(tab));

  return (
    <div className='flex min-w-0 flex-col gap-4'>
      <div role='tablist' className='flex gap-1 overflow-x-auto'>
        {TABS.map(({ tab: t, label }) => (
          <TabChip
            key={t}
            label={label}
            active={tab === t}
            onSelect={() => onTabChange(t)}
            trailing={pending[t] > 0 ? <PendingBadge n={pending[t]} /> : undefined}
          />
        ))}
      </div>
      {TABS.map(
        ({ tab: t }) =>
          (seen.has(t) || tab === t) && (
            <div key={t} role='tabpanel' hidden={tab !== t} className='flex flex-col gap-4'>
              {panels[t]}
            </div>
          )
      )}
    </div>
  );
}
