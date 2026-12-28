import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import ContentList from '../components/contents/ContentList';
import { PermanentDeleteDialog } from '../components/contents/PermanentDeleteDialog';
import { useInfiniteContents } from '../hooks/useInfiniteContents';
import { useContentSelectionCtx } from '../contexts/ContentSelectionContext';
import { useFilterState } from '../hooks/useFilterState';
import { useSortState } from '../hooks/useSortState';
import { useTrashActions } from '../hooks/useTrashActions';
import { useContentsViewValue } from '../hooks/useContentsViewValue';
import { setContentsListTotalCount } from '../utils/contentsListTotalCountStore';
import type { ContentsViewSettings } from '../types/contentsView';
import type { SortState } from '../types/ui';

const selectViewMode = (v: ContentsViewSettings) => v.viewMode;

// ゴミ箱で自然な既定は「最近消したものから」。URL に sort があればそちらを優先する
const DEFAULT_SORT: SortState = [{ field: 'deletedAt', order: 'desc' }];

const EMPTY_STATE = (
  <div className='flex flex-col items-center justify-center py-24 gap-3 text-muted-foreground'>
    <Trash2 size={40} className='opacity-30' />
    <p className='font-medium'>ゴミ箱は空です</p>
  </div>
);

/**
 * ゴミ箱。作品一覧（ContentsPage）と同じ一覧 UI・絞り込み・表示設定を共有し、
 * カードの操作だけが復元 / 完全削除に差し替わる（出し分けは pathname 由来の
 * ContentsListScope が担う。utils/contentsListScope.ts 参照）。
 *
 * カスタムビュー（useCustomViewSession）は呼ばない。ビューはサイドバーから
 * `/contents?` へ遷移する前提の機能で、ゴミ箱では開き直せないため。
 */
export default function TrashPage() {
  const [searchParams] = useSearchParams();
  const searchQuery = searchParams.get('q') ?? '';
  const { filterState } = useFilterState();
  const { sortState } = useSortState();

  const options = useMemo(
    () => ({
      trash: true,
      filterState,
      sortState: sortState.length > 0 ? sortState : DEFAULT_SORT
    }),
    [filterState, sortState]
  );
  const { products, isLoading, hasMore, totalCount, loadMore, refetch, cacheKey } =
    useInfiniteContents(20, searchQuery, options);

  // ヘッダーの「表示・絞り込み」ドロワーへ件数を渡す（一覧とヘッダーは兄弟で props を渡せない）。
  // ContentsPage と同じ理由で、まだ1件も無いローディング中は件数なし（null）を渡す
  const isInitialLoading = isLoading && products.length === 0;
  useEffect(() => {
    setContentsListTotalCount(isInitialLoading ? null : totalCount);
    return () => setContentsListTotalCount(null);
  }, [totalCount, isInitialLoading]);

  const viewMode = useContentsViewValue(selectViewMode);
  const selection = useContentSelectionCtx();
  const {
    dialogState,
    restore,
    restoreMany,
    openPermanentDeleteDialog,
    openBatchPermanentDeleteDialog,
    closeDialog,
    confirmPermanentDelete
  } = useTrashActions(refetch);

  // 選択モードバー（AppLayout のヘッダー配下）は一覧と兄弟なので Context 経由で繋ぐ。
  // ContentsPage と同じく毎レンダー登録し直して選択集合の最新を閉じ込める
  useEffect(() => {
    const selectedIds = Array.from(selection.selectedIds).map(Number);
    selection.registerBatchHandlers({
      restore: async () => {
        await restoreMany(selectedIds);
        selection.clearSelection();
      },
      permanentDelete: () => openBatchPermanentDeleteDialog(selectedIds)
    });
  });

  const { clearSelection } = selection;
  useEffect(() => {
    return () => clearSelection();
  }, [clearSelection]);

  const handleConfirmPermanentDelete = async () => {
    // 断られたら選択を残す
    if (await confirmPermanentDelete()) clearSelection();
  };

  return (
    <div className='flex flex-col h-full'>
      <div
        data-testid='trash-list-wrapper'
        // 余白の持たせ方は ContentsPage と同型（タイルはグリッドルート自身が外周余白を持つ）
        className={viewMode === 'tile' ? 'flex-1' : 'py-5 flex-1'}
        style={
          viewMode === 'tile'
            ? undefined
            : {
                paddingLeft: 'calc(max(0px, 1.25rem - env(safe-area-inset-left)))',
                paddingRight: 'calc(max(0px, 1.25rem - env(safe-area-inset-right)))'
              }
        }
      >
        <ContentList
          // 表示形式切替のたびに再マウントする理由は ContentsPage.tsx を参照
          key={viewMode}
          products={products}
          isLoading={isLoading}
          hasMore={hasMore}
          loadMore={loadMore}
          selection={selection}
          onRestore={restore}
          onPermanentDelete={openPermanentDeleteDialog}
          storageKey={cacheKey ? `${cacheKey}:${viewMode}` : undefined}
          cacheKey={cacheKey}
          emptyState={EMPTY_STATE}
        />
      </div>
      <PermanentDeleteDialog
        open={dialogState.open}
        title={dialogState.title}
        count={dialogState.ids.length}
        blocked={dialogState.blocked}
        onConfirm={handleConfirmPermanentDelete}
        onCancel={closeDialog}
      />
    </div>
  );
}
