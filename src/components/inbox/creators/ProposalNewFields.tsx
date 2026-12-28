import { memo, useId, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '../../../lib/utils';
import { PaymentPlanSelect } from './PaymentPlanSelect';
import { MISSING_CREATOR_HINT } from '../../../utils/creators/profileView';
import type { PlanOptions } from '../../../utils/payments/planOptions';
import {
  planChoiceKey,
  type PlanChoice,
  type ProposalDraft
} from '../../../utils/payments/proposalView';
import type { PaymentProposal } from '../../../../server/helpers/inbox/payments/planPaymentProposals';

type NewProposal = Extract<PaymentProposal, { kind: 'new' }>;

interface Props {
  proposal: NewProposal;
  /** 人が直した値（無い項目は案の値） */
  draft: ProposalDraft;
  planOptions: PlanOptions;
  hasCreator: boolean;
  /** 変えた項目だけを渡す */
  onChange: (partial: Partial<ProposalDraft>) => void;
  /** 省略するとプランを作る導線を出さない */
  onCreatePlan?: () => void;
  /** 操作不可（確定中など）。全部の入力欄を無効にする */
  disabled?: boolean;
}

function Field({
  label,
  htmlFor,
  className,
  dataField,
  children
}: {
  label: string;
  htmlFor?: string;
  className?: string;
  dataField?: string;
  children: ReactNode;
}) {
  return (
    <div data-field={dataField} className={className ?? 'flex min-w-0 flex-col gap-1'}>
      <label
        htmlFor={htmlFor}
        className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'
      >
        {label}
      </label>
      {children}
    </div>
  );
}

const symbolOf = (currency: string) => (currency === 'JPY' ? '¥' : currency);

/**
 * new の案の入力欄（承認済みデザインの 4 列グリッド）。月額は プラン・開始日・終了日・月額、
 * 単発は プラン・日付・金額。値は `ProposalDraft` を受けて、変えた項目を `onChange` で返す。
 *
 * SP（カードの幅が狭いとき）は月額の欄を出さない。カードが `@container` なので幅で切り替える
 * （ページから narrow を受け取らない）。金額の前置き（「¥」）は **Input 自身に枠を持たせて**
 * 絶対配置で重ねる（外側の箱に枠を持たせると、ダークで面が二重になる。docs/lessons.md 2026-09-27）。
 */
export const ProposalNewFields = memo(function ProposalNewFields({
  proposal,
  draft,
  planOptions,
  hasCreator,
  onChange,
  onCreatePlan,
  disabled = false
}: Props) {
  const uid = useId();
  const isOnce = proposal.cycle === 'once';
  const startedAt = draft.startedAt ?? proposal.startedAt;
  const endedAt =
    draft.endedAt !== undefined
      ? draft.endedAt
      : proposal.cycle === 'monthly'
        ? proposal.endedAt
        : null;
  const amount = draft.amount ?? proposal.amount;
  const symbol = symbolOf(proposal.currency);
  const amountId = `${uid}-amount`;

  const sitePlanName =
    draft.plan?.source === 'site'
      ? planOptions.options.find((o) => o.key === planChoiceKey(draft.plan as PlanChoice))?.name
      : undefined;
  const hint = !draft.plan
    ? 'プランを選ぶと確定できる。'
    : sitePlanName !== undefined && !hasCreator
      ? MISSING_CREATOR_HINT
      : null;

  return (
    <>
      <div className='@container'>
        <div className='grid grid-cols-1 gap-3 @md:grid-cols-4'>
          <Field
            label='プラン'
            dataField='plan'
            // 0 件の警告枠（文言 + ボタン）は 1 列に収まらないので、そのときだけ行全体を使う
            className={cn(
              'flex min-w-0 flex-col gap-1',
              hasCreator && planOptions.isEmpty && '@md:col-span-4'
            )}
          >
            <PaymentPlanSelect
              options={planOptions.options}
              isEmpty={planOptions.isEmpty}
              hasCreator={hasCreator}
              value={draft.plan}
              onChange={(plan) => onChange({ plan })}
              onCreatePlan={onCreatePlan}
              disabled={disabled}
            />
          </Field>
          <Field label={isOnce ? '日付' : '開始日'} htmlFor={`${uid}-start`}>
            <Input
              id={`${uid}-start`}
              inputMode='numeric'
              placeholder='YYYY-MM-DD'
              disabled={disabled}
              value={startedAt}
              onChange={(e) => onChange({ startedAt: e.target.value })}
              className='tabular-nums'
            />
          </Field>
          {isOnce ? (
            <div aria-hidden className='hidden @md:block' />
          ) : (
            <Field label='終了日' htmlFor={`${uid}-end`}>
              <Input
                id={`${uid}-end`}
                inputMode='numeric'
                placeholder='継続中'
                disabled={disabled}
                value={endedAt ?? ''}
                onChange={(e) =>
                  onChange({ endedAt: e.target.value === '' ? null : e.target.value })
                }
                className='tabular-nums'
              />
            </Field>
          )}
          <Field
            label={isOnce ? '金額' : '月額'}
            htmlFor={amountId}
            dataField='amount'
            className={
              isOnce ? 'flex min-w-0 flex-col gap-1' : 'hidden min-w-0 flex-col gap-1 @md:flex'
            }
          >
            <div className='relative'>
              <span
                aria-hidden
                className='pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground'
              >
                {symbol}
              </span>
              <Input
                id={amountId}
                disabled={disabled}
                inputMode='numeric'
                value={Number.isNaN(amount) ? '' : String(amount)}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw !== '' && !/^\d+$/.test(raw)) return;
                  onChange({ amount: raw === '' ? NaN : Number(raw) });
                }}
                className={`tabular-nums ${symbol.length > 1 ? 'pl-12' : 'pl-7'}`}
              />
            </div>
          </Field>
        </div>
      </div>
      {sitePlanName !== undefined && (
        <p className='text-xs text-muted-foreground'>
          確定すると、サイトのプラン「{sitePlanName}
          」をマスタに登録し、この契約に結ぶ（届いた他のプランも登録される）。
        </p>
      )}
      {hint && <p className='text-xs text-warning'>{hint}</p>}
    </>
  );
});
