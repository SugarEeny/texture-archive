import { X } from 'lucide-react';
import type { usePaymentsTab } from '../../../hooks/inbox/creators/usePaymentsTab';
import { proposalKey } from '../../../utils/payments/proposalView';
import { ConfirmAllBar } from './ConfirmAllBar';
import { PayeeImportedSections } from './PayeeImportedSections';
import { ProposalCard } from './ProposalCard';

interface Props {
  /** 決済が 1 件も届いていない人（空の注記を出す） */
  empty: boolean;
  tab: ReturnType<typeof usePaymentsTab>;
  /** 「処理済みも表示」。ON のとき下段に取り込み済みの契約と取り込まない決済を出す */
  showDone: boolean;
  /** pc = すべて確定の帯はカードの下 / sp = 下端に固定 */
  variant?: 'pc' | 'sp';
}

/**
 * 決済タブの中身（表示だけ。状態は `useCreatorDetail` の `usePaymentsTab`）。
 * 案のカード → すべて確定 → 取り込み済み・取り込まない決済。「届いたプラン」の欄は出さない（プランタブにある）。
 */
export function PaymentsTabBody({ empty, tab, showDone, variant = 'pc' }: Props) {
  if (empty) return <p className='text-sm text-muted-foreground'>決済はまだ届いていません</p>;

  const { fetched, data, proposals, payments, contracts, hasCreator } = tab;
  const { confirm } = tab;
  return (
    <div className='flex min-w-0 flex-col gap-4'>
      {confirm.banner !== null && (
        <div
          role='status'
          className='flex items-start gap-2 rounded-lg border border-warning px-3 py-2 text-xs font-semibold text-warning'
        >
          <span className='min-w-0 flex-1'>{confirm.banner}</span>
          <button type='button' aria-label='閉じる' onClick={confirm.dismissBanner}>
            <X className='size-4' aria-hidden />
          </button>
        </div>
      )}

      {fetched.isLoading && <p className='text-sm text-muted-foreground'>読み込み中…</p>}
      {fetched.error !== null && <p className='text-sm text-destructive'>{fetched.error}</p>}
      {data !== null && proposals.length === 0 && (
        <p className='text-sm text-muted-foreground'>未処理の案はありません</p>
      )}

      {proposals.map((p) => {
        const key = proposalKey(p);
        return (
          <ProposalCard
            key={key}
            proposal={p}
            payments={payments}
            contracts={contracts}
            draft={tab.draftFor(p)}
            planOptions={tab.planOptionsFor(p)}
            hasCreator={hasCreator}
            status={
              confirm.isConfirmed(key) ? 'confirmed' : confirm.isLocked(key) ? 'busy' : 'idle'
            }
            error={confirm.cardErrors[key] ?? null}
            actions={tab.actions}
          />
        );
      })}

      <ConfirmAllBar
        total={tab.openCount}
        progress={confirm.progress}
        canConfirmAll={confirm.canConfirmAll}
        missingCreator={!hasCreator}
        onConfirmAll={confirm.confirmAll}
        variant={variant === 'sp' ? 'fixed' : 'inline'}
      />

      {showDone && (
        <PayeeImportedSections
          contracts={contracts}
          payments={payments}
          onRestore={confirm.restore}
          disabled={confirm.isRunningAll}
        />
      )}
    </div>
  );
}
