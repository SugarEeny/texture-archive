import { SuccessBanner } from '@/components/common/SuccessBanner';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { TabChip } from '@/components/common/TabChip';
import { DuplicateCandidatesHeader } from '@/components/duplicates/DuplicateCandidatesHeader';
import { DuplicateCompareModal } from '@/components/duplicates/DuplicateCompareModal';
import { DuplicateDismissalRow } from '@/components/duplicates/DuplicateDismissalRow';
import { DuplicateEmptyState } from '@/components/duplicates/DuplicateEmptyState';
import { DuplicatePairRow } from '@/components/duplicates/DuplicatePairRow';
import { FingerprintBackfillCard } from '@/components/duplicates/FingerprintBackfillCard';
import { FLUSH_PX_5 } from '@/utils/safeArea';
import { useDuplicatesState } from './DuplicatesPage/useDuplicatesState';

/**
 * 重複整理。DLsite 版と FANZA 版、二重アップロード事故などで蔵書に重複した作品を
 * 機械が候補として並べ、人が左右を見比べて「実体を寄せる」か「統合削除」かを選ぶ。
 *
 * スキャン結果はサーバに保存されない（開くたびに索引から作り直す）ので、
 * 操作のあとは必ず取り直す（→ `useDuplicatesState`）。
 */
export default function DuplicatesPage() {
  const s = useDuplicatesState();

  return (
    <div className={`h-full overflow-y-auto py-4 sm:py-5 ${FLUSH_PX_5}`}>
      <div className='mx-auto flex max-w-4xl flex-col gap-6 pb-6'>
        <div>
          <h1 className='mb-1 text-xl font-bold tracking-[-0.01em] max-lg:sr-only'>重複整理</h1>
          <p className='text-sm text-muted-foreground'>
            同じ中身の作品を候補として並べます。片方のファイル実体だけを残して共有するか、
            片方を削除して 1 件にまとめるかを選べます。
          </p>
        </div>

        <div className='flex flex-col gap-4'>
          {/* 候補が 0 件なのが「重複が無い」からか「まだ計算していない」からかを、
              候補一覧より先に分かるようにする */}
          <FingerprintBackfillCard onCompleted={s.rescan} />

          <div className='flex flex-col gap-3'>
            <DuplicateCandidatesHeader
              stats={s.stats}
              shownPairs={s.pairs.length}
              isLoading={s.isLoading}
              onRescan={s.rescan}
            />

            <div role='tablist' aria-label='表示' className='flex flex-wrap items-center gap-2'>
              <TabChip
                id='duplicate-tab-candidates'
                controls='duplicate-panel-candidates'
                label='候補'
                count={s.pairs.length}
                active={s.tab === 'candidates'}
                onSelect={() => s.setTab('candidates')}
              />
              <TabChip
                id='duplicate-tab-dismissed'
                controls='duplicate-panel-dismissed'
                label='却下済み'
                count={s.dismissals.length}
                active={s.tab === 'dismissed'}
                onSelect={() => s.setTab('dismissed')}
              />
            </div>

            {s.tab === 'candidates' ? (
              <div
                role='tabpanel'
                id='duplicate-panel-candidates'
                aria-labelledby='duplicate-tab-candidates'
              >
                {s.pairs.length === 0 ? (
                  <DuplicateEmptyState
                    kind={s.isLoading ? 'loading' : 'candidates'}
                    onRescan={s.rescan}
                  />
                ) : (
                  <ul className='space-y-4'>
                    {s.pairs.map((pair) => (
                      <DuplicatePairRow
                        key={`${pair.a.id}-${pair.b.id}`}
                        pair={pair}
                        busy={s.busy}
                        onDismiss={s.dismiss}
                        onOrganize={s.openCompare}
                      />
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div
                role='tabpanel'
                id='duplicate-panel-dismissed'
                aria-labelledby='duplicate-tab-dismissed'
              >
                {s.dismissals.length === 0 ? (
                  <DuplicateEmptyState kind='dismissed' />
                ) : (
                  <ul className='space-y-4'>
                    {s.dismissals.map((d) => (
                      <DuplicateDismissalRow
                        key={`${d.a.id}-${d.b.id}`}
                        dismissal={d}
                        busy={s.busy}
                        onUndismiss={s.undismiss}
                      />
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* モーダルの state はページが持つ（行の JSX 内に置くと再取得のアンマウントで消える） */}
      {s.activePair !== null && (
        <DuplicateCompareModal
          pair={s.activePair}
          open
          onOpenChange={(open) => !open && s.closeCompare()}
          onDone={s.handleDone}
        />
      )}

      <SuccessBanner message={s.message} onDismiss={s.clearMessage} />
      <ErrorBanner error={s.error} onDismiss={s.clearError} />
    </div>
  );
}
