import { useCallback, useMemo, useState } from 'react';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { CollectedSelectionBar } from '@/components/inbox/CollectedSelectionBar';
import { DestructiveConfirmDialog } from '@/components/common/DestructiveConfirmDialog';
import { InboxStaleBanner } from '@/components/inbox/InboxStaleBanner';
import { PublisherConfirmAllBar } from '@/components/inbox/publishers/PublisherConfirmAllBar';
import { PublisherInboxTable } from '@/components/inbox/publishers/PublisherInboxTable';
import { PublishersEmptyState } from '@/components/inbox/publishers/PublishersEmptyState';
import { PublishersHeaderBar } from '@/components/inbox/publishers/PublishersHeaderBar';
import { useInboxCounts } from '@/hooks/inbox/useInboxCounts';
import { usePublisherChoices } from '@/hooks/inbox/publishers/usePublisherChoices';
import { usePublisherConfirm } from '@/hooks/inbox/publishers/usePublisherConfirm';
import { usePublisherInbox } from '@/hooks/inbox/publishers/usePublisherInbox';
import { usePublisherOptions } from '@/hooks/inbox/publishers/usePublisherOptions';
import { usePublisherDeletion } from '@/hooks/inbox/publishers/usePublisherDeletion';
import { usePublisherSelection } from '@/hooks/inbox/publishers/usePublisherSelection';
import { useIsNarrowViewport } from '@/hooks/useIsNarrowViewport';
import type { PublisherInboxItem } from '@/services/api/inboxPublishersApi';
import { buildPublisherDeleteMessage } from '@/utils/publishers/publisherDeletion';
import {
  collectConfirmAllTargets,
  countNoCandidate,
  countUnconfirmed,
  filterPublisherRows
} from '@/utils/publishers/publisherInboxView';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { BrandSpinner } from '@/components/common/BrandSpinner';

/**
 * パブリッシャーの取り込み（`/inbox/publishers`。admin 限定。認可の実体はサーバー側）。
 * 届いたプロフィールを Publisher へ結びつける 1 画面。一覧は絞らず 1 回取って画面で絞る。
 * 確定・まとめて確定のあとは一覧と取り込みの件数（サイドバーのバッジ）を取り直す。
 * 帯の variant は幅で切り替える（PC = 表の上の inline / SP = 下端の fixed）。
 */
export default function InboxPublishersPage() {
  const inbox = usePublisherInbox();
  const { reload: reloadCounts } = useInboxCounts();
  const { reload: reloadList, refresh: refreshList } = inbox;
  const isNarrow = useIsNarrowViewport();
  const [q, setQ] = useState('');
  const [showConfirmed, setShowConfirmed] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { options, loaded, add } = usePublisherOptions();
  const choices = usePublisherChoices({ add, reload: reloadList });
  const { selectionOf, choose, createByName } = choices;
  const onConfirmed = useCallback(() => void reloadCounts(), [reloadCounts]);
  const confirm = usePublisherConfirm({ selectionOf, reload: reloadList, onConfirmed });

  const refreshAll = useCallback(() => {
    void reloadCounts();
    return refreshList();
  }, [refreshList, reloadCounts]);

  const { isHidden } = confirm;
  const rows = useMemo(
    () =>
      filterPublisherRows(inbox.items, { showConfirmed, query: q, selectionOf }).filter(
        (i) => !isHidden(i)
      ),
    [inbox.items, showConfirmed, q, selectionOf, isHidden]
  );
  const targets = useMemo(() => collectConfirmAllTargets(rows, selectionOf), [rows, selectionOf]);

  const selection = usePublisherSelection(rows);
  const { exit: exitSelection, selectedIds, toggle: toggleSelected } = selection;
  const deletion = usePublisherDeletion({
    refresh: refreshList,
    onDeleted: exitSelection,
    onError: setDeleteError
  });
  const { requestSingle, requestBulk } = deletion;
  const onDeleteSelected = useCallback(
    () => requestBulk(rows.filter((r) => selectedIds.has(r.profileId))),
    [requestBulk, rows, selectedIds]
  );
  const deleteMessage = deletion.target ? buildPublisherDeleteMessage(deletion.target) : null;

  const { errorOf: choiceErrorOf, isCreating } = choices;
  const { errorOf: confirmErrorOf, canConfirm, isPending } = confirm;
  const state = useMemo(
    () => ({
      selectionOf,
      errorOf: (i: PublisherInboxItem) => choiceErrorOf(i) ?? confirmErrorOf(i),
      canConfirm,
      isBusy: (i: PublisherInboxItem) => isCreating(i) || isPending(i)
    }),
    [selectionOf, choiceErrorOf, confirmErrorOf, canConfirm, isCreating, isPending]
  );
  const handlers = useMemo(
    () => ({
      onSelect: choose,
      onCreate: createByName,
      onConfirm: confirm.confirm,
      onDelete: requestSingle,
      onToggle: (i: PublisherInboxItem) => toggleSelected(i.profileId)
    }),
    [choose, createByName, confirm.confirm, requestSingle, toggleSelected]
  );
  const { confirmAll } = confirm;
  const onConfirmAll = useCallback(() => void confirmAll(targets), [confirmAll, targets]);

  let body: React.ReactNode;
  if (inbox.error !== null) {
    body = <p className='py-16 text-center text-sm text-destructive'>{inbox.error}</p>;
  } else if (inbox.isLoading) {
    body = (
      <div className='flex items-center justify-center py-16'>
        <BrandSpinner size={20} data-testid='loading-spinner' className='text-muted-foreground' />
      </div>
    );
  } else if (inbox.items.length === 0) {
    body = <PublishersEmptyState kind='none' />;
  } else if (rows.length === 0) {
    body =
      q.trim() !== '' ? (
        <PublishersEmptyState kind='filtered' onClearSearch={() => setQ('')} />
      ) : (
        <PublishersEmptyState
          kind='allDone'
          showConfirmed={showConfirmed}
          onShowConfirmedChange={setShowConfirmed}
        />
      );
  } else {
    body = (
      <>
        <PublisherInboxTable
          items={rows}
          options={options}
          optionsLoaded={loaded}
          state={state}
          handlers={handlers}
          checks={{ active: selection.selectionMode, isSelected: selection.isSelected }}
        />
        {!isNarrow && (
          <p className='mt-3 text-xs text-muted-foreground'>確定・削除した行は一覧から消えます。</p>
        )}
      </>
    );
  }

  const showBar = inbox.error === null && !inbox.isLoading && !selection.selectionMode;
  const bar = showBar && (
    <PublisherConfirmAllBar
      count={targets.length}
      noCandidate={countNoCandidate(rows)}
      progress={confirm.progress}
      onConfirmAll={onConfirmAll}
      variant={isNarrow ? 'fixed' : 'inline'}
    />
  );

  return (
    <div className={`relative flex h-full flex-col gap-3 pt-5 lg:gap-4 ${FLUSH_PX_MASTER}`}>
      <PublishersHeaderBar
        search={{ q, onCommit: setQ, placeholder: '名前で検索' }}
        showConfirmed={showConfirmed}
        onShowConfirmedChange={setShowConfirmed}
        unmatchedCount={countUnconfirmed(inbox.items)}
        selectEntry={rows.length > 0 ? { onEnter: selection.enter, inline: isNarrow } : undefined}
        selectBar={
          selection.selectionMode && (
            <CollectedSelectionBar
              selectedCount={selection.selectedCount}
              onClear={exitSelection}
              onSelectAll={selection.selectAll}
              onDelete={onDeleteSelected}
            />
          )
        }
      />
      <InboxStaleBanner onRefresh={refreshAll} />
      {!isNarrow && bar}
      <div className='min-h-0 flex-1 overflow-y-auto'>{body}</div>
      {isNarrow && bar}
      {deleteMessage && (
        <DestructiveConfirmDialog
          open
          {...deleteMessage}
          busy={deletion.busy}
          onConfirm={deletion.confirm}
          onCancel={deletion.cancel}
        />
      )}
      <ErrorBanner error={deleteError} onDismiss={() => setDeleteError(null)} />
    </div>
  );
}
