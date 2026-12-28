import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import ContentList from '../components/contents/ContentList';
import ContentsEmptyState from '../components/contents/ContentsEmptyState';
import { useInfiniteContents } from '../hooks/useInfiniteContents';
import { useContentSelectionCtx } from '../contexts/ContentSelectionContext';
import { useAuth } from '../contexts/AuthContext';
import { FILTER_PARAM_KEYS, useFilterState } from '../hooks/useFilterState';
import { useSortState } from '../hooks/useSortState';
import { useDeleteContent } from '../hooks/useDeleteContent';
import { useCardVariantModal } from '../hooks/useCardVariantModal';
import { useCardDownloadModal } from '../hooks/useCardDownloadModal';
import { DeleteConfirmDialog } from '../components/contents/DeleteConfirmDialog';
import { ViewerVariantModal } from '../components/viewer/ViewerVariantModal';
import { CardDownloadModal } from '../components/download/CardDownloadModal';
import { useContentsViewValue } from '../hooks/useContentsViewValue';
import { useCustomViewSession } from '../hooks/useCustomViewSession';
import { setContentsListTotalCount } from '../utils/contentsListTotalCountStore';
import type { ContentsViewSettings } from '../types/contentsView';

const selectViewMode = (v: ContentsViewSettings) => v.viewMode;

export default function ContentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAdmin } = useAuth();
  const searchQuery = searchParams.get('q') ?? '';
  const { filterState, activeFilterCount } = useFilterState();
  // 条件で 0 件になったのか、作品そのものが無いのかで空表示の文言を分ける
  const hasConditions = activeFilterCount > 0 || searchQuery.trim() !== '';
  // 検索語も条件のうち。関数更新は続けて呼ぶと後勝ちになるので、1 回の更新でまとめて消す
  const clearConditions = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        ['q', ...FILTER_PARAM_KEYS].forEach((key) => next.delete(key));
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);
  const { sortState } = useSortState();
  // URL の view に合わせて表示設定のソースを切り替える（このページが唯一の持ち主）
  useCustomViewSession();

  const options = {
    filterState,
    ...(sortState.length > 0 && { sortState })
  };
  const { products, isLoading, hasMore, totalCount, loadMore, refetch, cacheKey } =
    useInfiniteContents(20, searchQuery, options);
  // ヘッダーの「表示・絞り込み」ドロワーへ件数を渡す（一覧とヘッダーは兄弟で props を渡せない）。
  // 条件を変えた瞬間は totalCount が 0 に戻るため、まだ1件も無いローディング中は件数なし（null）を
  // 渡してヘッダーが「0件」と言い切らないようにする（一覧側のスケルトンと歩調を合わせる）
  const isInitialLoading = isLoading && products.length === 0;
  useEffect(() => {
    setContentsListTotalCount(isInitialLoading ? null : totalCount);
    return () => setContentsListTotalCount(null);
  }, [totalCount, isInitialLoading]);
  const viewMode = useContentsViewValue(selectViewMode);
  // ContentList は key={viewMode} で再マウントする。POP 復元（sessionStorage の grid-state）は
  // viewMode ごとに独立した保存先を持つため、表示形式を行き来するセッションでは「そのモードを
  // 最後に離れた時点」の古い値になり得る。POP 復元は「このページに来た最初の一度」
  // （ブラウザ「戻る」相当）だけに限定し、以後の viewMode 切替はアンカーに任せる。
  // ContentList.tsx の variantClearedRef と同型の「render 中に一度だけ判定する」パターンだが、
  // こちらは判定結果（true/false）自体を子へ渡す必要があるため react-hooks/refs を明示的に外す
  /* eslint-disable react-hooks/refs */
  const isFirstContentListMountRef = useRef<boolean | null>(null);
  const allowPopRestore = isFirstContentListMountRef.current == null;
  if (allowPopRestore) {
    isFirstContentListMountRef.current = false;
  }
  /* eslint-enable react-hooks/refs */
  const selection = useContentSelectionCtx();
  const { dialogState, openDeleteDialog, closeDialog, confirmDelete, handleBatchDelete } =
    useDeleteContent(refetch);
  const {
    open: variantOpen,
    members: variantMembers,
    openVariantModal,
    closeModal: closeVariantModal,
    handleSelect: handleVariantSelect
  } = useCardVariantModal();
  const download = useCardDownloadModal();

  const handleVariantOpenChange = useCallback(
    (open: boolean) => {
      if (!open) closeVariantModal();
    },
    [closeVariantModal]
  );

  useEffect(() => {
    const selectedIds = Array.from(selection.selectedIds).map(Number);
    selection.registerBatchHandlers({
      delete: async () => {
        // 断られたら選択を残す（取り消してからもう一度消せるように）
        if (await handleBatchDelete(selectedIds)) selection.clearSelection();
      }
    });
  });

  const { clearSelection } = selection;
  useEffect(() => {
    return () => clearSelection();
  }, [clearSelection]);

  let emptyState: ReactNode;
  if (hasConditions) {
    const clear = (
      <Button variant='outline' onClick={clearConditions}>
        絞り込みを解除
      </Button>
    );
    emptyState = <ContentsEmptyState filtered action={clear} />;
  } else if (isAdmin) {
    emptyState = <ContentsEmptyState addable />;
  }

  return (
    <div className='flex flex-col h-full'>
      <div
        data-testid='contents-list-wrapper'
        // タイル表示は外周の余白を ContentList のグリッドルート自身（.ta-view-outer-pad、
        // タイル間の余白 tile.gapPx と揃える）に持たせるため、ここでは何も付けない。
        // それ以外は既存どおり固定 1.25rem（py-5 + safe-area 式の左右余白）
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
          // 表示形式（viewMode）切替のたびに ContentList ごと再マウントする。列数/行の高さが
          // モードで変わるため、Virtuoso の内部計測を作り直すのが最も単純で安全（差分更新は
          // アイテム高さの前提が食い違い測定が壊れる）。見ていた作品の位置は
          // contentsListAnchor（cacheKey 経由）が橋渡しする
          key={viewMode}
          products={products}
          isLoading={isLoading}
          hasMore={hasMore}
          loadMore={loadMore}
          selection={selection}
          onDelete={openDeleteDialog}
          onShowVariants={openVariantModal}
          onDownload={(product) => download.openDownloadModal(product.id)}
          storageKey={cacheKey ? `${cacheKey}:${viewMode}` : undefined}
          cacheKey={cacheKey}
          // eslint-disable-next-line react-hooks/refs -- render 中に一度だけ確定する値を渡す意図的パターン（上記参照）
          allowPopRestore={allowPopRestore}
          emptyState={emptyState}
        />
      </div>
      <DeleteConfirmDialog
        open={dialogState.open}
        title={dialogState.title}
        blocked={dialogState.blocked}
        onConfirm={confirmDelete}
        onCancel={closeDialog}
      />
      {/* バリアント一覧（ビューアーと同じモーダル）。仮想リストでカードが
          アンマウントされても消えないようページ側に置く */}
      <ViewerVariantModal
        open={variantOpen}
        onOpenChange={handleVariantOpenChange}
        members={variantMembers}
        onSelect={handleVariantSelect}
      />
      {/* ダウンロードも同じ理由でページ側に置く。一覧の payload には
          バリアントの files が無いので、開いてから詳細を取り直す */}
      <CardDownloadModal
        open={download.open}
        content={download.content}
        isLoading={download.isLoading}
        error={download.error}
        onClose={download.closeModal}
      />
    </div>
  );
}
