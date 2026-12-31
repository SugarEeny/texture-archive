import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { CenteredSpinner } from '@/components/common/CenteredSpinner';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { CollectedDetailScreen } from '@/components/inbox/detail/CollectedDetailScreen';
import { Button } from '@/components/ui/button';
import {
  useFolderImportItems,
  type FolderImportFilters
} from '@/hooks/folderImport/useFolderImportItems';
import type { ImportPicks } from '@/hooks/folderImport/useImportPicks';
import { useMatchActions } from '@/hooks/folderImport/useMatchActions';
import { useMatchDecisions } from '@/hooks/folderImport/useMatchDecisions';
import { useInboxDetailView, type InboxDetailViewOptions } from '@/hooks/inbox/useInboxDetailView';
import type { FolderImportItemDto } from '@/types/folderImport';
import { IMPORT_KIND_LABELS, importTargetKey } from '@/utils/folderImport/importItemView';
import { workKeyOf } from '@/utils/folderImport/workView';
import { parseOpenId } from '@/utils/collected/inboxDetailView';
import { ArrangementDialog } from '../arrange/ArrangementDialog';
import { MatchDetailPanel } from '../detail/MatchDetailPanel';
import { WaitingPanel } from '../detail/WaitingPanel';
import { WorkDetailPanel } from '../detail/WorkDetailPanel';
import { matchBulkActions } from './matchBulkActions';
import { MatchHeader } from './MatchHeader';
import { MatchList } from './MatchList';
import { MatchToolbar } from './MatchToolbar';

interface Props {
  /** 1 つの走査だけを見ているとき、その番号とフォルダの名前 */
  scan: { id: number; label: string } | null;
  onClearScan: () => void;
  picks: ImportPicks;
  /** 走査・照合・取り込みが終わるたびに進む。進んだら読み直す */
  revision: number;
  /** ほかの処理が走っている間は、決定を変えられない */
  busy: boolean;
  onRematch: () => void;
  onProceed: () => void;
  /** 持ち主と題名を決めるダイアログを開く。1 件だけのときは item を渡す */
  onRegisterNew: (item: FolderImportItemDto | null) => void;
}

/** 本体を入れ替えても同じ行を選んだままにするため、行の id ではなく作品のキーで持つ */
const VIEW_OPTIONS: InboxDetailViewOptions<FolderImportItemDto, number> = {
  param: 'id',
  parse: parseOpenId,
  keyOf: workKeyOf,
  serialize: String
};

/** 2. 照合の確認。左の一覧で選び、右（SP は 1 画面）で確かめて決める */
export function MatchStep({
  scan,
  onClearScan,
  picks,
  revision,
  busy,
  onRematch,
  onProceed,
  onRegisterNew
}: Props) {
  const [search, setSearch] = useState<Omit<FolderImportFilters, 'scanId'>>({
    kind: 'all',
    q: '',
    sort: 'path'
  });
  const scanId = scan?.id ?? null;
  const filters = useMemo<FolderImportFilters>(() => ({ ...search, scanId }), [search, scanId]);
  const { kind, q } = filters;
  const list = useFolderImportItems(filters);
  const { items, counts, total, reload } = list;
  const actions = useMatchActions({ ...list, onPick: picks.toggle });
  const { toggle, clearError } = actions;
  const view = useInboxDetailView(items, !list.isLoading, VIEW_OPTIONS);
  const { isNarrow, select, open, moveTo } = view;
  const isBusy = busy || actions.isBusy;

  const reloadList = useEffectEvent(() => {
    reload().catch(() => undefined);
  });
  const seenRevision = useRef(revision);
  useEffect(() => {
    if (seenRevision.current === revision) return;
    seenRevision.current = revision;
    reloadList();
  }, [revision]);

  const decisions = useMatchDecisions({
    items,
    selectedKey: view.selectedId,
    moveTo,
    actions,
    isBusy,
    keysEnabled: !isNarrow,
    onRegisterNew
  });
  const { index, item, choices, chosen, choose, addFound, handlers, arrangement } = decisions;

  const handleSelect = useCallback(
    (next: FolderImportItemDto) => (isNarrow ? open(next) : select(next)),
    [isNarrow, open, select]
  );
  const handleToggle = useCallback(
    (next: FolderImportItemDto) => {
      if (!busy) toggle(next);
    },
    [busy, toggle]
  );
  const handleSkipPicked = () => {
    void actions.skipAll(picks.items.map(({ id }) => id)).then((ok) => {
      if (ok) picks.clear();
    });
  };

  // 絞り込みの中の件数なので、全部を見ているときだけボタンに添える
  const proceedLabel =
    counts !== null && q === '' && scanId === null
      ? `取り込みの確認へ（${counts.selected.toLocaleString()} 件）`
      : '取り込みの確認へ';
  const waiting = kind === 'waiting' && (
    <WaitingPanel q={q} scanId={scanId} revision={revision} busy={busy} onRematch={onRematch} />
  );
  const positionOf = (at: number) =>
    `${IMPORT_KIND_LABELS[kind]} ${(at + 1).toLocaleString()} / ${total.toLocaleString()}`;
  const panelProps = { position: positionOf(index), revision, busy: isBusy };
  const detail =
    item !== null &&
    (item.work.length > 0 ? (
      <WorkDetailPanel {...panelProps} item={item} actions={handlers} />
    ) : (
      <MatchDetailPanel
        {...panelProps}
        item={item}
        choices={choices}
        chosenKey={chosen === null ? null : importTargetKey(chosen)}
        actions={{ ...handlers, onChoose: choose, onFound: addFound }}
      />
    ));

  return (
    <div className='relative flex min-h-0 flex-1 flex-col'>
      <div inert={view.detailOpen} className='flex min-h-0 flex-1 flex-col gap-3'>
        <MatchHeader
          kind={kind}
          counts={counts}
          onKindChange={(next) => setSearch((prev) => ({ ...prev, kind: next }))}
          scanLabel={scan?.label ?? null}
          onClearScan={onClearScan}
          proceedLabel={proceedLabel}
          onProceed={onProceed}
          onRematch={onRematch}
          busy={busy}
          narrow={isNarrow}
        />
        <div className='flex min-h-0 flex-1 gap-6'>
          <div className='flex min-w-0 flex-1 flex-col gap-2'>
            <MatchToolbar
              q={q}
              onSearch={(next) => setSearch((prev) => ({ ...prev, q: next }))}
              sort={filters.sort}
              onSort={(next) => setSearch((prev) => ({ ...prev, sort: next }))}
              targetCount={counts?.selected ?? 0}
              pickCount={picks.count}
              bulkActions={matchBulkActions({
                filters,
                counts,
                picks,
                selectAll: (target, selected) =>
                  void actions.selectAll(target, selected, { q, scanId }),
                confirmVariants: (target, expected) =>
                  void actions.confirmVariants(target, expected, { q, scanId })
              })}
              pickActions={[
                { label: '新規登録へ回す', onSelect: () => onRegisterNew(null) },
                ...(picks.all === null ? [{ label: '飛ばす', onSelect: handleSkipPicked }] : []),
                { label: '選択を外す', onSelect: picks.clear }
              ]}
              busy={isBusy}
              narrow={isNarrow}
            />
            <div className='min-h-0 flex-1'>
              {list.isLoading ? (
                <CenteredSpinner />
              ) : list.error !== null ? (
                <p className='py-16 text-center text-sm text-destructive'>{list.error}</p>
              ) : (
                <MatchList
                  items={items}
                  selectedId={item?.id ?? null}
                  narrow={isNarrow}
                  hasMore={list.hasMore}
                  isPicked={picks.isPicked}
                  onSelect={handleSelect}
                  onToggle={handleToggle}
                  onLoadMore={list.loadMore}
                  onClearSearch={q === '' ? null : () => setSearch((prev) => ({ ...prev, q: '' }))}
                />
              )}
            </div>
          </div>
          {!isNarrow && (
            <aside className='flex w-100 shrink-0 flex-col gap-4 overflow-y-auto pb-4'>
              {waiting && (
                <div className='rounded-xl border border-border bg-card p-4'>{waiting}</div>
              )}
              {detail && (
                <div className='rounded-xl border border-border bg-card p-4'>{detail}</div>
              )}
            </aside>
          )}
        </div>
        {isNarrow && (
          <Button type='button' size='lg' className='mb-3' disabled={busy} onClick={onProceed}>
            {proceedLabel}
          </Button>
        )}
      </div>
      {isNarrow && view.detailOpen && detail && (
        <CollectedDetailScreen onBack={view.close} onDelete={null} label='照合の詳細'>
          <div className='flex flex-col gap-6'>
            {detail}
            {waiting}
          </div>
        </CollectedDetailScreen>
      )}
      {arrangement.item !== null && (
        <ArrangementDialog
          {...panelProps}
          item={arrangement.item}
          arrangement={arrangement}
          position={positionOf(arrangement.index)}
        />
      )}
      <ErrorBanner error={actions.error} onDismiss={clearError} />
    </div>
  );
}
