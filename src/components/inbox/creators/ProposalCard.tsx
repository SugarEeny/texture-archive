import { memo, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { cn } from '../../../lib/utils';
import { formatPriceWithCurrency } from '../../../utils/formatPrice';
import {
  canConfirmProposal,
  lastPaidDay,
  pendingPaymentIds,
  proposalHeading,
  proposalKey,
  proposalSubtitle,
  proposalTag,
  type ProposalDraft
} from '../../../utils/payments/proposalView';
import type { PlanOptions } from '../../../utils/payments/planOptions';
import type {
  PaymentContractDto,
  PaymentDto
} from '../../../../server/helpers/inbox/payments/paymentDtoTypes';
import type { PaymentProposal } from '../../../../server/helpers/inbox/payments/planPaymentProposals';
import { ProposalEndBody } from './ProposalEndBody';
import { ProposalExtendBody } from './ProposalExtendBody';
import { ProposalNewFields } from './ProposalNewFields';
import { ProposalPaymentList } from './ProposalPaymentList';
import { ProposalReviewBody } from './ProposalReviewBody';

/** カードへの操作。1 つのオブジェクトにまとめ、props を増やさない（呼び出し側は useMemo で固定する） */
export interface ProposalCardActions {
  /** `key` は `proposalKey(proposal)`。変えた項目だけを渡す */
  onDraftChange: (key: string, partial: Partial<ProposalDraft>) => void;
  onConfirm: (proposal: PaymentProposal) => void;
  onSkip: (proposal: PaymentProposal) => void;
  onKeepOpen: (proposal: PaymentProposal) => void;
  /** 省略するとカードのプランを作る導線（選択肢の「プランを作る…」等）を出さない */
  onCreatePlan?: (key: string) => void;
}

/** idle = 操作できる / busy = 実行中で操作不可 / confirmed = 取り直し中（「確定済み」）で操作不可 */
export type ProposalCardStatus = 'idle' | 'busy' | 'confirmed';

interface Props {
  proposal: PaymentProposal;
  /** この支払先の全決済（見出し・副題・一覧の元） */
  payments: readonly PaymentDto[];
  contracts: readonly PaymentContractDto[];
  draft: ProposalDraft;
  /** このカードの額で作った選択肢（`buildPlanOptions`） */
  planOptions: PlanOptions;
  hasCreator: boolean;
  status?: ProposalCardStatus;
  /** カード内の警告枠に出す文言（重なりの 409 ならサーバーの文言） */
  error?: string | null;
  actions: ProposalCardActions;
}

const WARN_TAG = ['end', 'review'];

const money = (amount: number, currency: string) =>
  formatPriceWithCurrency(amount, currency) ?? `${currency} ${amount}`;

/** end は「どの契約か」が見出し（期間は副題）。それ以外は期間・日付が見出し */
function headingOf(
  p: PaymentProposal,
  payments: readonly PaymentDto[],
  contracts: readonly PaymentContractDto[]
) {
  if (p.kind !== 'end') {
    return { heading: proposalHeading(p, payments), subtitle: proposalSubtitle(p, payments) };
  }
  const label = contracts.find((c) => c.id === p.contractId)?.label ?? '契約';
  const last = lastPaidDay(p, payments);
  return {
    heading: `${label} ${money(p.amount, p.currency)}`,
    subtitle: `${p.startedAt} 〜 継続中${last ? ` ・ 最後の決済は ${last}` : ''}`
  };
}

/**
 * 案のカード（枠・見出し・副題・タグ・下段のボタンの共通部）。種類ごとの中身は
 * `ProposalNewFields` / `ProposalExtendBody` / `ProposalEndBody` / `ProposalReviewBody`。
 * 状態は持たない（開閉の内側の状態を除く）。操作は `actions` にまとめて返す。
 */
export const ProposalCard = memo(function ProposalCard({
  proposal,
  payments,
  contracts,
  draft,
  planOptions,
  hasCreator,
  status = 'idle',
  error = null,
  actions
}: Props) {
  const key = proposalKey(proposal);
  const disabled = status !== 'idle';
  const { heading, subtitle } = headingOf(proposal, payments, contracts);
  const warn = WARN_TAG.includes(proposal.kind);
  // memo した子へ毎回新しい配列・Map を渡さない
  const rows = useMemo(() => {
    const wanted = new Set(proposal.paymentIds);
    return payments.filter((p) => wanted.has(p.id));
  }, [payments, proposal.paymentIds]);
  const contractLabels = useMemo(() => new Map(contracts.map((c) => [c.id, c.label])), [contracts]);
  const canConfirm = !disabled && canConfirmProposal(proposal, draft, hasCreator);

  const skipButton = (
    <Button
      type='button'
      variant='ghost'
      size='sm'
      disabled={disabled}
      onClick={() => actions.onSkip(proposal)}
    >
      取り込まない
    </Button>
  );
  const confirmButton = (
    <Button
      type='button'
      size='sm'
      disabled={!canConfirm}
      onClick={() => actions.onConfirm(proposal)}
    >
      確定
    </Button>
  );

  return (
    <section
      data-testid='proposal-card'
      className={cn(
        'flex flex-col gap-3 rounded-xl border bg-card p-4',
        proposal.kind === 'review' ? 'border-warning' : 'border-border'
      )}
    >
      <div className='flex items-start gap-3'>
        <div className='min-w-0 flex-1'>
          <p className='text-base font-semibold tabular-nums'>{heading}</p>
          <p className='text-xs text-muted-foreground tabular-nums'>{subtitle}</p>
        </div>
        <span
          className={cn(
            'inline-flex h-5.5 shrink-0 items-center rounded-full px-2 text-[11px] font-medium',
            warn ? 'border border-warning text-warning' : 'bg-muted text-muted-foreground'
          )}
        >
          {proposalTag(proposal)}
        </span>
        {status === 'confirmed' && (
          <span className='inline-flex h-5.5 shrink-0 items-center rounded-full bg-success-soft px-2 text-[11px] font-medium text-success'>
            確定済み
          </span>
        )}
      </div>

      {proposal.kind === 'new' && (
        <ProposalNewFields
          proposal={proposal}
          draft={draft}
          planOptions={planOptions}
          hasCreator={hasCreator}
          disabled={disabled}
          onChange={(partial) => actions.onDraftChange(key, partial)}
          onCreatePlan={actions.onCreatePlan && (() => actions.onCreatePlan?.(key))}
        />
      )}
      {proposal.kind === 'extend' && (
        <ProposalExtendBody proposal={proposal} contracts={contracts} />
      )}
      {proposal.kind === 'end' && <ProposalEndBody proposal={proposal} />}
      {proposal.kind === 'review' && <ProposalReviewBody />}

      {error && (
        <p
          role='alert'
          className='rounded-lg border border-warning px-3 py-2 text-xs font-semibold text-warning'
        >
          {error}
        </p>
      )}

      {proposal.kind === 'end' ? (
        <div className='flex flex-wrap items-center justify-end gap-2'>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            disabled={disabled}
            onClick={() => actions.onKeepOpen(proposal)}
          >
            継続のままにする
          </Button>
          <Button
            type='button'
            size='sm'
            disabled={!canConfirm}
            onClick={() => actions.onConfirm(proposal)}
          >
            終了日を入れる
          </Button>
        </div>
      ) : proposal.kind === 'review' ? (
        <ProposalPaymentList
          payments={rows}
          contractLabels={contractLabels}
          actions={
            <>
              {pendingPaymentIds(proposal, payments).length > 0 && skipButton}
              <Button asChild variant='outline' size='sm'>
                <Link to='/master/subscription-contracts'>サブスク契約を開く</Link>
              </Button>
            </>
          }
        />
      ) : (
        <ProposalPaymentList
          payments={rows}
          actions={
            <>
              {skipButton}
              {confirmButton}
            </>
          }
        />
      )}
    </section>
  );
});
