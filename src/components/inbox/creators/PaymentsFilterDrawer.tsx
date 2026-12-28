import { useRef } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { InboxFilterDrawerShell, FilterEyebrow } from '../InboxFilterDrawerShell';
import type { PlatformOption } from '../../../utils/payments/payeeFilter';

export interface PaymentsFilterDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  platforms: readonly PlatformOption[];
  /** null は全プラットフォーム */
  platformId: number | null;
  onPlatformChange: (platformId: number | null) => void;
  /** 表示トグル（決済は「取り込み済み」、プランは「登録済み」を含めるか） */
  showAll: boolean;
  onShowAllChange: (next: boolean) => void;
  /** スイッチ行の文言（「取り込み済みも表示」/「登録済みも表示」） */
  toggleLabel: string;
  onReset: () => void;
  /** 主ボタンの文言。親が「51 支払先を表示」等（読み込み中は「結果を表示」）を組んで渡す */
  showLabel: string;
}

const ALL = 'all';

/**
 * 決済・プランの取り込み一覧の絞り込みドロワー（プラットフォーム + 表示トグル）。
 * 選んだ時点で即反映する。開いたときは Select のトリガーにフォーカスする
 */
export function PaymentsFilterDrawer({
  open,
  onOpenChange,
  platforms,
  platformId,
  onPlatformChange,
  showAll,
  onShowAllChange,
  toggleLabel,
  onReset,
  showLabel
}: PaymentsFilterDrawerProps) {
  const platformRef = useRef<HTMLDivElement>(null);

  return (
    <InboxFilterDrawerShell
      open={open}
      onOpenChange={onOpenChange}
      onReset={onReset}
      showLabel={showLabel}
      onOpenAutoFocus={(e) => {
        const trigger = platformRef.current?.querySelector<HTMLElement>('[role="combobox"]');
        if (!trigger) return;
        e.preventDefault();
        trigger.focus();
      }}
    >
      <div ref={platformRef}>
        <FilterEyebrow>プラットフォーム</FilterEyebrow>
        <Select
          value={platformId === null ? ALL : String(platformId)}
          onValueChange={(v) => onPlatformChange(v === ALL ? null : Number(v))}
        >
          <SelectTrigger aria-label='プラットフォーム' className='w-full bg-card'>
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
        <FilterEyebrow>表示</FilterEyebrow>
        <label className='flex h-10 cursor-pointer items-center justify-between gap-2 rounded-lg px-3 text-sm font-medium hover:bg-accent'>
          <span aria-hidden>{toggleLabel}</span>
          <Switch checked={showAll} onCheckedChange={onShowAllChange} aria-label={toggleLabel} />
        </label>
      </div>
    </InboxFilterDrawerShell>
  );
}
