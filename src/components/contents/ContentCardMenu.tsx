import { CheckCircle, RotateCcw, SquareMinus, Trash2 } from 'lucide-react';
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator
} from '../ui/context-menu';
import type { Content } from '../../types/ui';
import { cn } from '../../lib/utils';
import { useContentSelectionCtx } from '../../contexts/ContentSelectionContext';
import type { MenuAction } from './contentCardMenuActions';
import { ignoreContextMenuOpeningRelease } from './contentCardMenuActions';
import { ContentCardContextMenuContent } from './ContentCardContextMenuContent';
import { ContentListSubMenu } from './ContentListSubMenu';
import { TrashCardMenuContent } from './TrashCardMenuContent';
import type { ContentsListScope } from '../../utils/contentsListScope';

export { ContentCardContextMenuContent } from './ContentCardContextMenuContent';

interface BatchMenuProps {
  selectedCount: number;
  onDeselect?: () => void;
  onBatchDelete?: () => void;
  /** 選択中の作品 id。マイリストへの一括追加に使う */
  selectedContentIds?: number[];
  onReleaseMenuShield?: () => void;
}

export function ContentCardBatchContextMenuContent({
  selectedCount,
  onDeselect,
  onBatchDelete,
  selectedContentIds,
  onReleaseMenuShield
}: BatchMenuProps) {
  const batchActions: MenuAction[] = [
    ...(onDeselect
      ? [
          { type: 'item' as const, label: '選択を解除', icon: SquareMinus, onClick: onDeselect },
          { type: 'separator' as const }
        ]
      : []),
    { type: 'item', label: '完了にする', icon: CheckCircle, onClick: () => {} },
    { type: 'item', label: '進捗をリセット', icon: RotateCcw, onClick: () => {} },
    { type: 'separator' },
    {
      type: 'item',
      label: '削除',
      icon: Trash2,
      destructive: true,
      onClick: () => onBatchDelete?.()
    }
  ];
  return (
    // body が pointer-events:none の間（useMenuOutsideShield）もメニュー自身は操作可能にする
    <ContextMenuContent className='pointer-events-auto'>
      <ContextMenuLabel className='text-xs text-muted-foreground px-2 py-1'>
        {selectedCount}件選択中
      </ContextMenuLabel>
      <ContextMenuSeparator />
      {selectedContentIds && selectedContentIds.length > 0 && (
        <>
          <ContentListSubMenu
            contentIds={selectedContentIds}
            onBeforeOpenDialog={onReleaseMenuShield}
          />
          <ContextMenuSeparator />
        </>
      )}
      {batchActions.map((action, i) =>
        action.type === 'separator' ? (
          <ContextMenuSeparator key={i} />
        ) : (
          <ContextMenuItem
            key={action.label}
            className={cn(
              'gap-2 cursor-pointer',
              action.destructive && 'text-destructive focus:text-destructive'
            )}
            onClick={action.onClick}
            onPointerUp={ignoreContextMenuOpeningRelease}
          >
            <action.icon size={14} />
            {action.label}
          </ContextMenuItem>
        )
      )}
    </ContextMenuContent>
  );
}

interface ContentCardMenuContentProps {
  product: Content;
  /** 'trash' ならゴミ箱専用メニュー（復元 / 完全削除）へ丸ごと差し替える。既定は作品一覧 */
  scope?: ContentsListScope;
  onNavigate: () => void;
  onEdit?: () => void;
  onAddToSelection: (id: string) => void;
  onDelete?: (id: number, title: string) => void;
  /** ゴミ箱のみ。単一の復元 */
  onRestore?: (id: number) => void;
  /** ゴミ箱のみ。単一の完全削除（確認ダイアログはページ側が出す） */
  onPermanentDelete?: (id: number, title: string) => void;
  /** バリアントを持つ場合のみ渡される */
  onShowVariants?: () => void;
  onDownload?: () => void;
  /** 右クリックされたトラックの fileIndex（トラック外なら null） */
  ctxTrackIndex?: number | null;
  /** マイリスト作成ダイアログを開く前の shield 解放 */
  onReleaseMenuShield?: () => void;
}

export function ContentCardMenuContent({
  product,
  scope,
  onNavigate,
  onEdit,
  onAddToSelection,
  onDelete,
  onRestore,
  onPermanentDelete,
  onShowVariants,
  onDownload,
  ctxTrackIndex,
  onReleaseMenuShield
}: ContentCardMenuContentProps) {
  const { selectionMode, selectedCount, selectedIds, removeFromSelection } =
    useContentSelectionCtx();

  if (scope === 'trash') {
    return (
      <TrashCardMenuContent
        selectedCount={selectionMode ? selectedCount : null}
        onDeselect={selectionMode ? () => removeFromSelection(String(product.id)) : undefined}
        // 一括の実体は選択モードバー（SelectionModeBar）と同じハンドラをページ側が渡す。
        // ここでは単一メニューと同じ口を使い、対象は選択集合か自分自身かで呼び分ける
        onRestore={onRestore ? () => onRestore(product.id) : undefined}
        onPermanentDelete={
          onPermanentDelete ? () => onPermanentDelete(product.id, product.title) : undefined
        }
      />
    );
  }

  if (selectionMode) {
    return (
      <ContentCardBatchContextMenuContent
        selectedCount={selectedCount}
        onDeselect={() => removeFromSelection(String(product.id))}
        selectedContentIds={[...selectedIds].map(Number).filter(Number.isFinite)}
        onReleaseMenuShield={onReleaseMenuShield}
      />
    );
  }
  return (
    <ContentCardContextMenuContent
      product={product}
      onNavigate={onNavigate}
      onEdit={onEdit}
      onSelect={() => onAddToSelection(String(product.id))}
      onDelete={onDelete}
      onShowVariants={onShowVariants}
      onDownload={onDownload}
      ctxTrackIndex={ctxTrackIndex}
      onReleaseMenuShield={onReleaseMenuShield}
    />
  );
}
