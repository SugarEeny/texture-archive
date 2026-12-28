import { X, CheckCircle, RotateCcw, Trash2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Button } from '../ui/button';
import { cn } from '../../lib/utils';
import { DESTRUCTIVE_OUTLINE_CLASS } from '../common/destructiveStyles';
import { SelectionListMenu } from './SelectionListMenu';
import { SelectionQueueButton } from './SelectionQueueButton';
import type { ContentsListScope } from '../../utils/contentsListScope';

interface SelectionModeBarProps {
  /** 'trash' なら復元 / 完全削除の2つに差し替える。既定は作品一覧 */
  scope?: ContentsListScope;
  selectedCount: number;
  onClear: () => void;
  onBatchComplete: () => void;
  onBatchResetProgress: () => void;
  onBatchDelete: () => void;
  /** ゴミ箱のみ */
  onBatchRestore?: () => void;
  /** ゴミ箱のみ。確認ダイアログはページ側が出す */
  onBatchPermanentDelete?: () => void;
}

function ActionButton({
  label,
  icon: Icon,
  onClick,
  destructive
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <Button
      variant='outline'
      size='sm'
      aria-label={label}
      onClick={onClick}
      className={destructive ? cn(DESTRUCTIVE_OUTLINE_CLASS) : 'gap-1.5'}
    >
      <Icon size={14} />
      <span className='hidden sm:inline'>{label}</span>
    </Button>
  );
}

export function SelectionModeBar({
  scope,
  selectedCount,
  onClear,
  onBatchComplete,
  onBatchResetProgress,
  onBatchDelete,
  onBatchRestore,
  onBatchPermanentDelete
}: SelectionModeBarProps) {
  // ゴミ箱では進捗も未読管理もマイリストも意味を持たない。出せるのは復元と完全削除だけ
  const isTrash = scope === 'trash';

  return (
    <div className='flex items-center gap-3 h-10'>
      <Button
        variant='ghost'
        size='icon'
        aria-label='選択解除'
        onClick={onClear}
        className='shrink-0'
      >
        <X size={16} />
      </Button>

      <span className='text-sm font-medium shrink-0'>{selectedCount}件選択中</span>

      <div className='flex items-center gap-2 ml-auto'>
        {isTrash ? (
          <>
            <ActionButton label='復元' icon={RotateCcw} onClick={() => onBatchRestore?.()} />
            <ActionButton
              label='完全削除'
              icon={Trash2}
              destructive
              onClick={() => onBatchPermanentDelete?.()}
            />
          </>
        ) : (
          <>
            <SelectionQueueButton />
            <SelectionListMenu />
            <ActionButton label='完了にする' icon={CheckCircle} onClick={onBatchComplete} />
            <ActionButton label='進捗をリセット' icon={RotateCcw} onClick={onBatchResetProgress} />
            <ActionButton label='削除' icon={Trash2} destructive onClick={onBatchDelete} />
          </>
        )}
      </div>
    </div>
  );
}
