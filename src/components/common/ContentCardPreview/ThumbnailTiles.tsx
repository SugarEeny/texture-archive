import { ImageIcon, LayoutGrid, RotateCcw, Trash2, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface TileProps {
  icon: LucideIcon;
  label: string;
  disabled: boolean;
  danger?: boolean;
  onClick?: () => void;
}

function Tile({ icon: Icon, label, disabled, danger, onClick }: TileProps) {
  return (
    // disabled ボタンのクリックが祖先へ伝わるかはブラウザ依存なので、包む要素で確実に止める
    <div className='contents' onClick={(e) => e.stopPropagation()}>
      <button
        type='button'
        aria-label={label}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          'flex h-14 w-35 flex-col items-center justify-center gap-1 rounded-lg border border-on-art-fg/35 bg-on-art-scrim backdrop-blur-sm text-xs font-medium leading-4',
          danger && !disabled ? 'text-on-art-danger' : 'text-on-art-fg',
          disabled ? 'cursor-not-allowed' : 'cursor-pointer'
        )}
      >
        {/* 無効でも面は有効と同じにそろえ、薄くするのは中身だけ */}
        <span
          data-tile-content
          className={cn('flex flex-col items-center gap-1', disabled && 'opacity-50')}
        >
          <Icon size={20} aria-hidden='true' />
          {label}
        </span>
      </button>
    </div>
  );
}

interface Props {
  hasThumbnail: boolean;
  canReset: boolean;
  onPickFromDevice: () => void;
  onOpenFileList?: () => void;
  onReset?: () => void;
  onClear: () => void;
}

/** 2×2 の固定順タイル。選べないものは無効表示で常に 4 つ出す */
export function ThumbnailTiles({
  hasThumbnail,
  canReset,
  onPickFromDevice,
  onOpenFileList,
  onReset,
  onClear
}: Props) {
  return (
    <div className='grid grid-cols-2 gap-2'>
      <Tile icon={ImageIcon} label='端末の画像を選ぶ' disabled={false} onClick={onPickFromDevice} />
      <Tile
        icon={LayoutGrid}
        label='一覧から選ぶ'
        disabled={!onOpenFileList}
        onClick={onOpenFileList}
      />
      <Tile icon={RotateCcw} label='元に戻す' disabled={!canReset || !onReset} onClick={onReset} />
      <Tile icon={Trash2} label='削除' danger disabled={!hasThumbnail} onClick={onClear} />
    </div>
  );
}
