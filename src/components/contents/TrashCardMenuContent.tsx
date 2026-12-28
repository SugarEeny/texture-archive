import { RotateCcw, SquareMinus, Trash2 } from 'lucide-react';
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator
} from '../ui/context-menu';
import { cn } from '../../lib/utils';
import type { MenuAction } from './contentCardMenuActions';
import { ignoreContextMenuOpeningRelease } from './contentCardMenuActions';

/**
 * ゴミ箱のカードメニュー。
 *
 * 通常のカードメニュー（続きから / 詳細 / 編集 / 完了 / 進捗リセット / マイリスト）は
 * ゴミ箱の作品に対してどれも成立しないため、項目を足し引きするのではなくメニューごと
 * 差し替える。出せる操作は復元と完全削除だけ。
 */
interface Props {
  /** 単一メニューなら null、選択モードなら選択件数 */
  selectedCount: number | null;
  onDeselect?: () => void;
  onRestore?: () => void;
  onPermanentDelete?: () => void;
}

export function TrashCardMenuContent({
  selectedCount,
  onDeselect,
  onRestore,
  onPermanentDelete
}: Props) {
  const actions: MenuAction[] = [
    ...(onDeselect
      ? [
          { type: 'item' as const, label: '選択を解除', icon: SquareMinus, onClick: onDeselect },
          { type: 'separator' as const }
        ]
      : []),
    { type: 'item', label: '復元', icon: RotateCcw, onClick: () => onRestore?.() },
    { type: 'separator' },
    {
      type: 'item',
      label: '完全削除',
      icon: Trash2,
      destructive: true,
      onClick: () => onPermanentDelete?.()
    }
  ];

  return (
    // body が pointer-events:none の間（useMenuOutsideShield）もメニュー自身は操作可能にする
    <ContextMenuContent className='pointer-events-auto'>
      {selectedCount != null && (
        <>
          <ContextMenuLabel className='text-xs text-muted-foreground px-2 py-1'>
            {selectedCount}件選択中
          </ContextMenuLabel>
          <ContextMenuSeparator />
        </>
      )}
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
