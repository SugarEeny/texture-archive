import { memo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { cn } from '../../../lib/utils';
import { PlanOptionRow } from './PlanOptionRow';
import type { PlanOption } from '../../../utils/payments/planOptions';
import { planChoiceKey, type PlanChoice } from '../../../utils/payments/proposalView';

interface Props {
  /** `buildPlanOptions` の結果（同じ額の契約あり → 現行 → 廃止の順） */
  options: readonly PlanOption[];
  /** プランが 1 つも無い */
  isEmpty: boolean;
  /** クリエイターが決まっているか。未決定の間は選べない */
  hasCreator: boolean;
  value: PlanChoice | null;
  onChange: (choice: PlanChoice) => void;
  /** 「プランを作る」。プラン作成ダイアログを開く側（ページ）の仕事 */
  /** 「プランを作る」。省略すると、一覧の「プランを作る…」と 0 件の警告枠のボタンを出さない */
  onCreatePlan?: () => void;
  /** 操作不可（確定中など）。開けない */
  disabled?: boolean;
}

const TRIGGER_BASE =
  'flex h-9 w-full min-w-0 items-center gap-2 rounded-lg border bg-background px-3 text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50';

/**
 * 案のカードのプランの選択（承認済みデザイン「プランの選択 ・ 開いたところ」）。
 * 状態（クリエイター・選択値）は持たず、開閉だけを内側に持つ。
 *
 * - クリエイター未決定: 選べるものが無ければ無効で「先にクリエイターを選ぶ」。サイトのプランがあれば開ける
 * - プランが 0 件: 警告枠「このクリエイターにはプランがありません」+「プランを作る」
 * - 未選択: 警告枠のセレクトで「プランを選ぶ」
 * - 一覧: サイトのプランがあるときだけ区画見出し（マスタのプラン / サイトのプラン（未登録））・各行に月額・
 *   現在の選択にチェック・廃止は淡く（「廃止」タグ）・クリエイターがあれば末尾に「プランを作る…」
 */
export const PaymentPlanSelect = memo(function PaymentPlanSelect({
  options,
  isEmpty,
  hasCreator,
  value,
  onChange,
  onCreatePlan,
  disabled = false
}: Props) {
  const [open, setOpen] = useState(false);

  // クリエイター未決定でも、サイトのプランがあれば開ける（マスタの区画は出ない）
  if (!hasCreator && options.length === 0) {
    return (
      <button
        type='button'
        role='combobox'
        aria-label='プラン'
        aria-expanded={false}
        disabled
        className={cn(TRIGGER_BASE, 'border-border text-muted-foreground opacity-60')}
      >
        <span className='min-w-0 flex-1 truncate'>先にクリエイターを選ぶ</span>
        <ChevronDown className='size-4 shrink-0' aria-hidden />
      </button>
    );
  }

  if (isEmpty) {
    return (
      <div className='flex flex-wrap items-center gap-3 rounded-lg border border-warning px-3 py-2'>
        <span className='min-w-45 flex-1 text-xs font-semibold text-warning'>
          このクリエイターにはプランがありません
        </span>
        {onCreatePlan && (
          <Button type='button' size='sm' disabled={disabled} onClick={onCreatePlan}>
            プランを作る
          </Button>
        )}
      </div>
    );
  }

  const selected = options.find((o) => value !== null && o.key === planChoiceKey(value)) ?? null;
  const select = (o: PlanOption) => {
    onChange(o.choice);
    setOpen(false);
  };
  const masterOptions = options.filter((o) => o.section === 'master');
  const siteOptions = options.filter((o) => o.section === 'site');
  const sections = [
    { key: 'master', title: 'マスタのプラン', options: masterOptions, separated: false },
    {
      key: 'site',
      title: 'サイトのプラン（未登録）',
      options: siteOptions,
      separated: masterOptions.length > 0
    }
  ].filter((sec) => sec.options.length > 0);
  // 区画が 1 つ（マスタだけ）のときは見出しを出さない（従来どおり）
  const showHeadings = siteOptions.length > 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type='button'
          role='combobox'
          aria-label='プラン'
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            TRIGGER_BASE,
            selected ? 'border-border-strong' : 'border-warning',
            disabled && 'opacity-60'
          )}
        >
          <span className={cn('min-w-0 flex-1 truncate', !selected && 'text-muted-foreground')}>
            {selected ? selected.name : 'プランを選ぶ'}
          </span>
          <ChevronDown className='size-4 shrink-0 text-muted-foreground' aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className='w-85 max-sm:w-(--radix-popover-trigger-width) rounded-xl p-1'
      >
        <div role='listbox' aria-label='プラン'>
          {sections.map((sec) => (
            <div key={sec.key} role='group' aria-label={sec.title}>
              {showHeadings && (
                <div
                  aria-hidden
                  className={cn(
                    'px-2 pt-2 pb-1 text-[11px] leading-3.5 font-bold tracking-[0.08em] text-muted-foreground',
                    sec.separated && 'mt-1 border-t border-border pt-3'
                  )}
                >
                  {sec.title}
                </div>
              )}
              {sec.options.map((o) => (
                <PlanOptionRow
                  key={o.key}
                  option={o}
                  current={value !== null && o.key === planChoiceKey(value)}
                  onSelect={select}
                />
              ))}
            </div>
          ))}
        </div>
        {hasCreator && onCreatePlan && (
          <button
            type='button'
            onClick={() => {
              setOpen(false);
              onCreatePlan();
            }}
            className='mt-1 flex min-h-9 w-full items-center rounded-lg border-t border-border px-2 py-1.5 text-left text-sm text-primary hover:bg-accent'
          >
            プランを作る…
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
});
