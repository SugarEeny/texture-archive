import { useCallback, useMemo, useState } from 'react';
import { CreatorDetailPanel } from '@/components/inbox/creators/CreatorDetailPanel';
import { CreatorInboxCaption } from '@/components/inbox/creators/CreatorInboxCaption';
import { CreatorInboxList } from '@/components/inbox/creators/CreatorInboxList';
import { CreatorKindChips } from '@/components/inbox/creators/CreatorKindChips';
import { CreatorsEmptyState } from '@/components/inbox/creators/CreatorsEmptyState';
import { CreatorsHeaderBar } from '@/components/inbox/creators/CreatorsHeaderBar';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { InboxStaleBanner } from '@/components/inbox/InboxStaleBanner';
import { SameCreatorsSection } from '@/components/inbox/creators/same/SameCreatorsSection';
import { PayeeDetailScreen } from '@/components/inbox/creators/PayeeDetailScreen';
import { PaymentsFilterDrawer } from '@/components/inbox/creators/PaymentsFilterDrawer';
import { useCreatorInbox } from '@/hooks/inbox/creators/useCreatorInbox';
import { useSameCreators } from '@/hooks/inbox/creators/useSameCreators';
import { useInboxCounts } from '@/hooks/inbox/useInboxCounts';
import { useInboxDetailView } from '@/hooks/inbox/useInboxDetailView';
import { useMasterData } from '@/contexts/useMasterData';
import {
  CREATOR_INBOX_DETAIL_OPTIONS,
  countCreatorKinds,
  creatorEmptyReason,
  creatorInboxKeyOf,
  filterCreatorInbox,
  summarizeCreators,
  type CreatorInboxFilterState,
  type CreatorKind
} from '@/utils/creators/creatorInboxFilter';
import { platformOptions } from '@/utils/payments/payeeFilter';
import { activeFilterCount, filterChips, resetFilters } from '@/utils/payments/payeeFilterSummary';
import type { CreatorInboxItem } from '@/services/api/inboxCreatorsApi';
import { afterModalRewind } from '@/utils/modalHistoryStack';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { BrandSpinner } from '@/components/common/BrandSpinner';

interface WorkspaceProps {
  items: readonly CreatorInboxItem[];
  showDone: boolean;
  reload: () => void;
  onConfirmed: () => void;
  refresh: () => Promise<void>;
  onError: (message: string) => void;
}

/**
 * 一覧と右ペイン。**一覧の読み込みが済んでから描く**（`useInboxDetailView` は PC で `?creator=` を
 * 読んだら一覧の有無にかかわらず外すので、空の一覧の間に呼ぶと初期選択が失われる）。
 */
function CreatorWorkspace({
  items,
  showDone,
  reload,
  onConfirmed,
  refresh,
  onError
}: WorkspaceProps) {
  const detail = useInboxDetailView(items, true, CREATOR_INBOX_DETAIL_OPTIONS);
  const selected = items.find((i) => creatorInboxKeyOf(i) === detail.selectedId) ?? null;
  const panel = selected && (
    <CreatorDetailPanel
      key={creatorInboxKeyOf(selected)}
      item={selected}
      reload={reload}
      onConfirmed={onConfirmed}
      showDone={showDone}
      // 消えたら選択を外す。SP は確認ダイアログの履歴を巻き戻してから一覧へ戻る
      deletion={{ refresh, onError, onGone: () => afterModalRewind(detail.close) }}
      variant={detail.isNarrow ? 'sp' : 'pc'}
    />
  );
  return (
    <>
      {/* SP で詳細を開いている間は一覧側を操作不可にする（フォーカス・タブ移動も含めて隠す） */}
      <div
        inert={detail.detailOpen}
        className='grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-[340px_minmax(0,1fr)]'
      >
        <div className='min-h-0 overflow-y-auto'>
          <CreatorInboxList
            items={items}
            selectedKey={detail.selectedId}
            onSelect={detail.isNarrow ? detail.open : detail.select}
            showChevron={detail.isNarrow}
          />
        </div>
        {!detail.isNarrow && panel && (
          <div className='lg:sticky lg:top-0 lg:max-h-full lg:self-start lg:overflow-y-auto'>
            {panel}
          </div>
        )}
      </div>
      {detail.isNarrow && detail.detailOpen && selected && (
        <PayeeDetailScreen
          title={selected.name}
          ariaLabel='クリエイターの詳細'
          onBack={detail.close}
        >
          {panel}
        </PayeeDetailScreen>
      )}
    </>
  );
}

/**
 * クリエイターの取り込み（`/inbox/creators`。admin 限定。認可の実体はサーバー側）。
 * 決済・プラン・プロフィールをクリエイター単位に束ね、右ペインのタブで人が確定する。
 *
 * PC は左＝クリエイターの一覧（340px）、右＝選択した人の詳細。選択・SP での詳細の開閉は
 * `useInboxDetailView`（`?creator=`）。絞り込み（プラットフォーム・未処理の種類・「処理済みも表示」・検索）は
 * ページの state で、一覧は絞らず 1 回取って画面で計算する。一覧の上の帯は、別々のクリエイターになっている
 * 同じ人の案内（`SameCreatorsSection`。一覧に居ない人の組も出る）。右ペインは `key={キー}` で作り直す。
 */
export default function InboxCreatorsPage() {
  const inbox = useCreatorInbox();
  const { reload: reloadCounts } = useInboxCounts();
  const same = useSameCreators();
  const { refresh: refreshMaster } = useMasterData();
  const [error, setError] = useState<string | null>(null);
  // 対応の確定・受け皿の削除で「同じ人かもしれない組」も変わるので、一覧と一緒に取り直す
  const { reload: reloadInbox, refresh: refreshInbox } = inbox;
  const { reload: reloadSame } = same;
  const reloadList = useCallback(() => {
    reloadInbox();
    reloadSame();
  }, [reloadInbox, reloadSame]);
  const refreshList = useCallback(() => {
    reloadSame();
    return refreshInbox();
  }, [refreshInbox, reloadSame]);
  // 帯の「更新」: 件数も取り直すが、帯を戻すかは一覧の取り直しの結果だけで決める
  const refreshAll = useCallback(() => {
    reloadCounts();
    return refreshList();
  }, [refreshList, reloadCounts]);
  const handleMerged = () => {
    reloadInbox();
    reloadCounts();
    void refreshMaster();
  };
  const [filters, setFilters] = useState<CreatorInboxFilterState>({
    platformId: null,
    kinds: [],
    showDone: false,
    q: ''
  });
  const { platformId, kinds, showDone, q } = filters;

  const platforms = useMemo(() => platformOptions(inbox.items), [inbox.items]);
  const filtered = useMemo(() => filterCreatorInbox(inbox.items, filters), [inbox.items, filters]);
  const counts = useMemo(
    () => countCreatorKinds(inbox.items, { platformId, q }),
    [inbox.items, platformId, q]
  );
  const summary = summarizeCreators(filtered);
  const toggleKind = (kind: CreatorKind) =>
    setFilters({
      ...filters,
      kinds: kinds.includes(kind) ? kinds.filter((k) => k !== kind) : [...kinds, kind]
    });

  let body: React.ReactNode;
  if (inbox.error !== null) {
    body = <p className='py-16 text-center text-sm text-destructive'>{inbox.error}</p>;
  } else if (inbox.isLoading) {
    body = (
      <div className='flex items-center justify-center py-16'>
        <BrandSpinner size={20} data-testid='loading-spinner' className='text-muted-foreground' />
      </div>
    );
  } else if (filtered.length === 0) {
    const reason = creatorEmptyReason(inbox.items.length, filters);
    body =
      reason === 'filtered' ? (
        <CreatorsEmptyState
          kind='filtered'
          onClearFilters={() => setFilters({ ...filters, platformId: null, kinds: [], q: '' })}
        />
      ) : reason === 'allDone' && !showDone ? (
        <CreatorsEmptyState
          kind='allDone'
          showDone={showDone}
          onShowDoneChange={(next) => setFilters({ ...filters, showDone: next })}
        />
      ) : (
        <CreatorsEmptyState kind='none' />
      );
  } else {
    body = (
      <CreatorWorkspace
        items={filtered}
        showDone={showDone}
        reload={reloadList}
        onConfirmed={reloadCounts}
        refresh={refreshList}
        onError={setError}
      />
    );
  }

  const showLabel = inbox.isLoading
    ? '結果を表示'
    : `${filtered.length.toLocaleString()} クリエイターを表示`;

  return (
    <div className={`relative flex h-full flex-col gap-3 pt-5 lg:gap-4 ${FLUSH_PX_MASTER}`}>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      <CreatorsHeaderBar
        search={{
          q,
          onCommit: (next) => setFilters({ ...filters, q: next }),
          placeholder: 'クリエイター名で検索'
        }}
        filter={{
          count: activeFilterCount(platformId, showDone),
          renderDrawer: (open, onOpenChange) => (
            <PaymentsFilterDrawer
              open={open}
              onOpenChange={onOpenChange}
              platforms={platforms}
              platformId={platformId}
              onPlatformChange={(id) => setFilters({ ...filters, platformId: id })}
              showAll={showDone}
              onShowAllChange={(next) => setFilters({ ...filters, showDone: next })}
              toggleLabel='処理済みも表示'
              onReset={() => setFilters(resetFilters(filters, 'showDone'))}
              showLabel={showLabel}
            />
          )
        }}
      />
      <div className='flex min-h-0 flex-1 flex-col'>
        <div className='mb-2 lg:hidden'>
          <CreatorKindChips compact counts={counts} selected={kinds} onToggle={toggleKind} />
        </div>
        {/* キャプションは全幅なので、下の一覧・詳細の見出しと接すると詰まって見える。間を 8px あける */}
        <div className='mb-2'>
          <CreatorInboxCaption
            count={filtered.length}
            total={counts.total}
            chips={filterChips(platformId, showDone, platforms, '処理済みを含む')}
            spSummary={summary.caption.sp}
            loading={inbox.isLoading}
            kinds={{ counts, selected: kinds, onToggle: toggleKind }}
          />
        </div>
        <SameCreatorsSection same={same} onMerged={handleMerged} />
        <InboxStaleBanner onRefresh={refreshAll} className='mb-2 lg:w-[340px]' />
        {body}
      </div>
    </div>
  );
}
