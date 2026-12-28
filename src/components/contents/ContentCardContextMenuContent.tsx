import { MousePointer2 } from 'lucide-react';
import { ContextMenuContent, ContextMenuItem, ContextMenuSeparator } from '../ui/context-menu';
import type { Content } from '../../types/ui';
import { cn } from '../../lib/utils';
import { useEnqueueContent } from '../../hooks/useEnqueueContent';
import { useOverlayEntry } from '../../hooks/useOverlayEntry';
import { buildMenuActions, ignoreContextMenuOpeningRelease } from './contentCardMenuActions';
import { ContentListSubMenu } from './ContentListSubMenu';
import { PlaylistSubMenu } from './PlaylistSubMenu';
import { resolveActiveItem } from '../../utils/cardActiveItem';
import { isPlayableContentType } from '../../utils/contentTypeGroups';

interface Props {
  product: Content;
  onNavigate: () => void;
  onEdit?: () => void;
  onSelect?: () => void;
  onDelete?: (id: number, title: string) => void;
  /** バリアントを持つ場合のみ渡される */
  onShowVariants?: () => void;
  /** ゴミ箱では未指定にして導線ごと消す */
  onDownload?: () => void;
  ctxTrackIndex?: number | null;
  /** マイリスト作成ダイアログを開く前の shield 解放（onDelete と同じ経路） */
  onReleaseMenuShield?: () => void;
}

export function ContentCardContextMenuContent({
  product,
  onNavigate,
  onEdit,
  onSelect,
  onDelete,
  onShowVariants,
  onDownload,
  ctxTrackIndex,
  onReleaseMenuShield
}: Props) {
  const { enqueueFromContent, enqueueTrackFromContent, canEnqueue } = useEnqueueContent();
  const onAddToQueue = canEnqueue(product.type, product.files?.length ?? 0)
    ? () => enqueueFromContent(product)
    : undefined;
  const onAddTrackToQueue =
    onAddToQueue && ctxTrackIndex != null
      ? () => enqueueTrackFromContent(product, ctxTrackIndex)
      : undefined;
  /**
   * プレイリストへ入れられるトラック。ctxTrackIndex があればその1件だけ。
   *
   * 判定は `isPlayableContentType`（キューの入口と同じ述語）。ここだけ独自に
   * 書くと装置が増えたときに取りこぼす — 実際、動画がキューで鳴るようになった後も
   * ここが音声限定のまま残り、動画だけプレイリストへ入れられなかった。
   */
  const playlistItems =
    isPlayableContentType(product.type) && (product.files?.length ?? 0) > 0
      ? resolveActiveItem(product, 0)
          .files.filter((f) => ctxTrackIndex == null || f.fileIndex === ctxTrackIndex)
          .map((f) => ({ contentId: product.id, fileIndex: f.fileIndex, fileName: f.fileName }))
      : [];

  // 重ねて再生: トラック選択があればそのトラック（キューのトラック追加と同じ取り方）、無ければ先頭
  const overlayItem = resolveActiveItem(product, 0);
  const overlayFile = overlayItem.files.find((f) => f.fileIndex === (ctxTrackIndex ?? 0));
  const overlay = useOverlayEntry(
    overlayFile
      ? {
          contentTypeId: overlayItem.contentTypeId,
          contentId: overlayItem.id,
          fileIndex: overlayFile.fileIndex,
          title: overlayItem.title,
          thumbnailUrl: overlayItem.thumbnailUrl,
          durationMs: overlayFile.length
        }
      : null
  );

  const actions = [
    ...(onSelect
      ? [{ type: 'item' as const, label: '選択', icon: MousePointer2, onClick: onSelect }]
      : []),
    ...buildMenuActions(product, {
      onNavigate,
      onDelete,
      onEdit,
      onAddToQueue,
      onAddTrackToQueue,
      onShowVariants,
      onDownload,
      onOverlay: overlay.available ? overlay.add : undefined
    })
  ];
  return (
    // body が pointer-events:none の間（useMenuOutsideShield）もメニュー自身は操作可能にする
    <ContextMenuContent className='pointer-events-auto'>
      <ContentListSubMenu contentIds={[product.id]} onBeforeOpenDialog={onReleaseMenuShield} />
      {playlistItems.length > 0 && (
        <PlaylistSubMenu items={playlistItems} onBeforeOpenDialog={onReleaseMenuShield} />
      )}
      <ContextMenuSeparator />
      {actions.map((action, i) =>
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
