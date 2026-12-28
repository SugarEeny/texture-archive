import {
  Play,
  Info,
  Pencil,
  CheckCircle,
  RotateCcw,
  Trash2,
  ListPlus,
  Layers,
  GalleryHorizontalEnd,
  Download
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { PointerEvent } from 'react';
import type { Content } from '../../types/ui';

export type MenuAction =
  | { type: 'item'; label: string; icon: LucideIcon; destructive?: boolean; onClick: () => void }
  | { type: 'separator' };

/**
 * Radix の ContextMenuItem は「自身に pointerdown していない pointerup」を
 * event.currentTarget.click() で自動選択に変換する(@radix-ui/react-menu 内部仕様)。
 * 右クリックでメニューを開いた直後、ビューポート端でのシフト配置によりカーソル直下に
 * 項目が来ると、開いた右クリックのボタンを離しただけで項目が誤って選択されてしまう。
 * 右ボタン(button===2)の pointerup に限って合成クリックを止める
 * （左クリックでの選択・タッチの長押しドラッグ選択には影響しない）。
 */
export function ignoreContextMenuOpeningRelease(event: PointerEvent): void {
  if (event.button === 2) event.preventDefault();
}

/** 未指定の操作は項目ごと出さない（詳細を見るだけは必須） */
export interface MenuActionHandlers {
  onNavigate: () => void;
  onDelete?: (id: number, title: string) => void;
  onEdit?: () => void;
  onAddToQueue?: () => void;
  onAddTrackToQueue?: () => void;
  onShowVariants?: () => void;
  /** ゴミ箱では実体を落とせないので、呼び出し側が未指定にして導線ごと消す */
  onDownload?: () => void;
  /** 今の再生を止めずに重ねて鳴らす。追加できない時は未指定にして項目ごと消す */
  onOverlay?: () => void;
}

export function buildMenuActions(product: Content, handlers: MenuActionHandlers): MenuAction[] {
  const {
    onNavigate,
    onDelete,
    onEdit,
    onAddToQueue,
    onAddTrackToQueue,
    onShowVariants,
    onDownload,
    onOverlay
  } = handlers;
  const viewLabel =
    product.progressPercent != null && product.progressPercent > 0 && !product.isCompleted
      ? '続きから'
      : '最初から';
  return [
    { type: 'item', label: viewLabel, icon: Play, onClick: () => {} },
    ...(onAddToQueue
      ? [{ type: 'item' as const, label: 'キューに追加', icon: ListPlus, onClick: onAddToQueue }]
      : []),
    ...(onAddTrackToQueue
      ? [
          {
            type: 'item' as const,
            label: 'このトラックをキューに追加',
            icon: ListPlus,
            onClick: onAddTrackToQueue
          }
        ]
      : []),
    ...(onOverlay
      ? [{ type: 'item' as const, label: '重ねて再生', icon: Layers, onClick: onOverlay }]
      : []),
    { type: 'item', label: '詳細を見る', icon: Info, onClick: onNavigate },
    ...(onShowVariants
      ? [
          {
            type: 'item' as const,
            label: 'バリアント一覧',
            icon: GalleryHorizontalEnd,
            onClick: onShowVariants
          }
        ]
      : []),
    { type: 'separator' },
    ...(onDownload
      ? [{ type: 'item' as const, label: 'ダウンロード', icon: Download, onClick: onDownload }]
      : []),
    ...(onEdit ? [{ type: 'item' as const, label: '編集', icon: Pencil, onClick: onEdit }] : []),
    {
      type: 'item',
      label: product.isCompleted ? '完了を解除' : '完了にする',
      icon: CheckCircle,
      onClick: () => {}
    },
    { type: 'item', label: '進捗をリセット', icon: RotateCcw, onClick: () => {} },
    { type: 'separator' },
    {
      type: 'item',
      label: '削除',
      icon: Trash2,
      destructive: true,
      onClick: () => onDelete?.(product.id, product.title)
    }
  ];
}
