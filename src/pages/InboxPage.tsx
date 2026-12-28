import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { collectedCreateBlock } from '@/utils/collected/collectedFileSetGroupView';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { CollectedHeaderBar } from '@/components/inbox/CollectedHeaderBar';
import { CollectedListCaption } from '@/components/inbox/CollectedListCaption';
import { CollectedList } from '@/components/inbox/CollectedList';
import { InboxStaleBanner } from '@/components/inbox/InboxStaleBanner';
import { CollectedDeleteDialog } from '@/components/inbox/CollectedDeleteDialog';
import { CollectedDetailPanel } from '@/components/inbox/detail/CollectedDetailPanel';
import { CollectedDetailScreen } from '@/components/inbox/detail/CollectedDetailScreen';
import { ContentPickerDialog } from '@/components/dashboard/ContentPickerDialog';
import { useCollectedList, EMPTY_COLLECTED_FILTERS } from '@/hooks/inbox/useCollectedList';
import { useCollectedDetail } from '@/hooks/inbox/useCollectedDetail';
import { useCollectedCandidates } from '@/hooks/inbox/useCollectedCandidates';
import { useCollectedSelection } from '@/hooks/inbox/useCollectedSelection';
import { useCollectedDeletion } from '@/hooks/inbox/useCollectedDeletion';
import { useCollectedFileSets } from '@/hooks/inbox/useCollectedFileSets';
import { useInboxCounts } from '@/hooks/inbox/useInboxCounts';
import { useInboxDetailView } from '@/hooks/inbox/useInboxDetailView';
import { isDefaultFilters } from '@/utils/collected/collectedFilterSummary';
import { buildCollectedFacts } from '@/utils/collected/collectedFacts';
import {
  clearCollectedResolved,
  invalidateCollectedResolved
} from '@/utils/collected/collectedResolvedCache';
import { useMasterData } from '@/contexts/useMasterData';
import { useRefreshMasterOnUnknownPlatform } from '@/hooks/inbox/useRefreshMasterOnUnknownPlatform';
import { addPagePathFor, editPagePathFor } from '@/utils/collected/collectedRoutes';
import { collectedDestinationKind } from '@/utils/collected/collectedRoutes';
import { afterModalRewind } from '@/utils/modalHistoryStack';
import { api } from '@/services/api';
import type { CollectedItem } from '@/services/api/inboxApi';
import type { Content } from '@/types/ui';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { BrandSpinner } from '@/components/common/BrandSpinner';

/**
 * 採録一覧（ブラウザ拡張が投函した商品ページの姿）。admin 限定（認可の実体はサーバー側の requireAdmin）。
 *
 * PC（lg 以上）は分割ペイン: 左＝一覧（CollectedList）、右＝選択中の1件の詳細（CollectedDetailPanel）。
 * SP はマスター→ディテール（承認済みデザイン案 A）: 一覧の行タップで詳細を全画面で重ね、
 * 「‹ 一覧」で戻る。開閉と選択の状態は `useInboxDetailView` に集約する。
 * ここから作品にする経路は2つ: 「作品を作る」= 種別に応じた追加ページへ `?collected=` 付きで
 * 流し込む / 「既存作品へ」= 作品ピッカーで選んだ作品の編集ページへ同じく流し込む。
 * 「採用」は値を書かず鍵だけ入れる（値の反映は一括反映の1本に任せる）
 */
export default function InboxPage() {
  const navigate = useNavigate();
  const { platforms } = useMasterData();
  const list = useCollectedList();
  useRefreshMasterOnUnknownPlatform(list.items);
  const { reload: reloadCounts } = useInboxCounts();
  // 切り替えのバッジ（メタデータ）は、一覧の未反映の件数が動いたとき（採用・削除・一括反映の後）に取り直す。
  // 最初の読み込みで確定した値は基準にするだけで、取り直さない
  const unlinked = list.counts.unlinked;
  const lastUnlinkedRef = useRef<number | null>(null);
  useEffect(() => {
    if (list.isLoading) return;
    if (lastUnlinkedRef.current !== null && lastUnlinkedRef.current !== unlinked) reloadCounts();
    lastUnlinkedRef.current = unlinked;
  }, [list.isLoading, unlinked, reloadCounts]);
  const [linkTarget, setLinkTarget] = useState<CollectedItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 選択・SP での詳細の開閉は1本のフックに集約する（PC は先頭自動選択、SP は自動選択しない）。
  // listReady は「初回読み込みが完了したか」＝ isLoading の否定
  const detail = useInboxDetailView(list.items, !list.isLoading);
  const selectedItem = list.items.find((it) => it.id === detail.selectedId) ?? null;

  // 採録の種別（基本欄の呼び名を決める）。「作品を作る」の行き先と同じ判定で、購入付きなら購入。
  // Platform マスタに無ければ null（呼び名は中立へ倒れる）。右パネル・削除の両方で使い回す
  const platformTypeFor = useCallback(
    (target: CollectedItem) => collectedDestinationKind(target, platforms),
    [platforms]
  );

  // 帯の「更新」で進める。照合結果（resolved）を前の値のまま取り直す鍵
  const [resolvedRev, setResolvedRev] = useState(0);
  const { resolved, error: resolvedError } = useCollectedDetail(selectedItem, resolvedRev);
  // 作品ファイルを消した・破棄した後は、その採録を取り直して一覧の行も差し替える（右パネルと
  // 左の一覧を食い違わせない。採用 handleAdopt と同じ手順で、resolved のキャッシュも捨てる）
  const handleFileSetsChanged = useCallback(
    (id: number) => {
      void api
        .getCollected(id)
        .then((refreshed) => {
          list.replaceItem(refreshed);
          invalidateCollectedResolved(refreshed.id);
        })
        .catch(() => setError('作品ファイルの状態を更新できませんでした。再読み込みしてください'));
    },
    [list]
  );
  const fileSets = useCollectedFileSets(selectedItem, handleFileSetsChanged);
  const candidates = useCollectedCandidates(selectedItem);
  const selection = useCollectedSelection();
  const { removeItems } = list;
  // SP で詳細から削除したら一覧へ戻る（PC は close が ?id 無しでは何もしないので実質そのまま）
  // 確認ダイアログの履歴を巻き戻した後に戻る（先に navigate(-1) すると巻き戻しと二重に戻る）
  const handleDeleted = useCallback(() => {
    selection.clear();
    afterModalRewind(detail.close);
  }, [selection, detail]);
  const deletion = useCollectedDeletion({
    removeItems,
    onDeleted: handleDeleted,
    onError: setError
  });

  const handleCreate = useCallback(
    (item: CollectedItem) => {
      // 受信中は作らない（Enter の経路もここを通る。理由は右パネルの注記に出ている）
      if (collectedCreateBlock(item.fileSetGroups) === 'receiving') return;
      const type = collectedDestinationKind(item, platforms);
      if (!type) {
        setError(
          `プラットフォーム「${item.platform}」の種別が分かりません。マスタを確認してください`
        );
        return;
      }
      navigate(addPagePathFor(type, item.id));
    },
    [navigate, platforms]
  );
  const handleLink = useCallback((item: CollectedItem) => setLinkTarget(item), []);
  const handlePicked = (contentId: number, content: Content) => {
    if (!linkTarget) return;
    const path = editPagePathFor(contentId, content.platformType, linkTarget.id);
    // ピッカーの履歴を巻き戻した後に遷移する（開いたまま先に遷移すると巻き戻しが遷移先を打ち消す）
    afterModalRewind(() => navigate(path));
  };

  const handleAdopt = useCallback(
    (contentId: number) => {
      // 失敗の詳細はフックが logger に残す。ここは閉じられる帯で知らせるだけ
      void candidates.adopt(contentId).then((refreshed) => {
        if (!refreshed) {
          setError('採用できませんでした。もう一度試してください');
          return;
        }
        list.replaceItem(refreshed);
        invalidateCollectedResolved(refreshed.id);
      });
    },
    [candidates, list]
  );

  // 右パネルの削除。購入の値は既に取れている resolved から組む（追加の取得はしない）。
  // resolved がまだ無い / 失敗したときは purchaseUnknown で安全側（金額を出さない警告）へ倒す
  const { requestSingle, requestBulk } = deletion;
  const handleDeleteSingle = useCallback(
    (item: CollectedItem) => {
      const { purchase } = buildCollectedFacts(item, resolved, platformTypeFor(item));
      requestSingle(
        item,
        purchase === null || purchase === 'none'
          ? null
          : {
              purchasedAt: purchase.purchasedAt,
              amount: purchase.amount,
              // 「取り込み済み」の印が実際に付いているか。未取り込みなら印の話をしない
              imported: purchase.linked
            },
        purchase === null || resolvedError !== null
      );
    },
    [requestSingle, resolved, resolvedError, platformTypeFor]
  );

  const { items } = list;
  const { isSelected } = selection;
  const handleBulkDelete = useCallback(() => {
    requestBulk(items.filter((it) => isSelected(it.id)));
  }, [requestBulk, items, isSelected]);

  // 一覧へ渡す選択の操作子。毎レンダー新しい object にすると行の memo が外れる
  const selectionControls = useMemo(
    () => ({
      active: selection.selectionMode,
      isSelected: selection.isSelected,
      handleRowClick: selection.handleRowClick,
      toggle: selection.toggle,
      clear: selection.clear
    }),
    [
      selection.selectionMode,
      selection.isSelected,
      selection.handleRowClick,
      selection.toggle,
      selection.clear
    ]
  );

  const { filters, reloadInPlace } = list;
  // 帯の「更新」: 選択行・右パネルを崩さずその場で取り直す。失敗は reject して帯を戻す
  const handleReloadList = useCallback(async () => {
    try {
      await reloadInPlace();
      // キャッシュを捨ててから rev を進める（逆だとキャッシュの古い値が返る）
      clearCollectedResolved();
      setResolvedRev((r) => r + 1);
    } catch {
      setError('一覧を更新できませんでした');
      throw new Error('一覧を更新できませんでした');
    }
  }, [reloadInPlace]);
  const emptyReason: 'filtered' | 'none' | null =
    list.items.length > 0 ? null : isDefaultFilters(filters) ? 'none' : 'filtered';

  let leftBody: React.ReactNode;
  if (list.error) {
    leftBody = <p className='py-16 text-center text-sm text-destructive'>{list.error}</p>;
  } else if (list.isLoading && list.items.length === 0) {
    leftBody = (
      <div className='flex items-center justify-center py-16'>
        <BrandSpinner size={20} data-testid='loading-spinner' className='text-muted-foreground' />
      </div>
    );
  } else {
    leftBody = (
      <CollectedList
        items={list.items}
        selectedId={detail.selectedId}
        onSelect={detail.select}
        onActivate={handleCreate}
        onOpen={detail.isNarrow ? detail.open : undefined}
        hasMore={list.hasMore}
        isLoadingMore={list.isLoadingMore}
        loadMore={list.loadMore}
        total={list.total}
        emptyReason={emptyReason}
        onClearFilters={() => list.setFilters(EMPTY_COLLECTED_FILTERS)}
        selection={selectionControls}
      />
    );
  }

  // 右パネル（PC は列の中、SP は CollectedDetailScreen の中）で共有する1つの要素。
  // SP では上部バーの削除に譲るため onDelete を渡さない（CollectedDetailScreen 側の削除ボタンと二重にしない）
  const panel = (
    <CollectedDetailPanel
      item={selectedItem}
      resolved={resolved}
      resolvedError={resolvedError}
      candidates={candidates}
      platformType={selectedItem ? platformTypeFor(selectedItem) : null}
      fileSets={fileSets}
      actions={{
        onCreate: handleCreate,
        onLink: handleLink,
        onDelete: detail.isNarrow ? null : handleDeleteSingle
      }}
      onAdopt={handleAdopt}
    />
  );

  return (
    <div className={`relative flex h-full flex-col gap-3 pt-5 lg:gap-4 ${FLUSH_PX_MASTER}`}>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {/* SP で詳細を開いている間は一覧側を操作不可にする（フォーカス・タブ移動も含めて隠す） */}
      <div inert={detail.detailOpen} className='flex min-h-0 flex-1 flex-col gap-3 lg:gap-4'>
        <CollectedHeaderBar
          isNarrow={detail.isNarrow}
          selection={{
            selectionMode: selection.selectionMode,
            bar: {
              selectedCount: selection.selectedCount,
              onClear: selection.clear,
              onSelectAll: () => selection.selectAll(list.items),
              onDelete: handleBulkDelete
            },
            onEnter: selection.enterSelectionMode
          }}
          filter={{
            filters,
            onChange: list.setFilters,
            counts: list.counts,
            platforms,
            total: list.total,
            loading: list.isLoading
          }}
          onApply={() => navigate('/inbox/apply')}
        />
        <div className='grid min-h-0 flex-1 grid-cols-1 gap-6 max-lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[440px_minmax(0,1fr)]'>
          <div className='flex min-h-0 flex-col max-lg:-mx-2'>
            <CollectedListCaption
              filters={filters}
              total={list.total}
              allCount={list.counts.all}
              loading={list.isLoading}
            />
            <InboxStaleBanner
              count={{ displayed: list.total, probe: list.probeTotal }}
              onRefresh={handleReloadList}
              resetKey={JSON.stringify(filters)}
              className='my-2 max-lg:mx-2'
            />
            <div className='min-h-0 flex-1'>{leftBody}</div>
          </div>
          {!detail.isNarrow && (
            <div className='lg:sticky lg:top-0 lg:max-h-full lg:self-start lg:overflow-y-auto'>
              {panel}
            </div>
          )}
        </div>
      </div>
      {detail.isNarrow && detail.detailOpen && selectedItem && (
        <CollectedDetailScreen
          onBack={detail.close}
          onDelete={() => handleDeleteSingle(selectedItem)}
        >
          {panel}
        </CollectedDetailScreen>
      )}
      <CollectedDeleteDialog
        open={deletion.target !== null}
        target={deletion.target}
        busy={deletion.busy}
        onConfirm={deletion.confirm}
        onCancel={deletion.cancel}
      />
      <ContentPickerDialog
        open={linkTarget !== null}
        onOpenChange={(open) => {
          if (!open) setLinkTarget(null);
        }}
        onSelect={handlePicked}
      />
    </div>
  );
}
