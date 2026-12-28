import { useRef } from 'react';
import { MoreHorizontal, Pencil, Repeat2, X } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';

interface Props {
  /** ラベルをその場で編集できるか（削除予定・読み込み前は false） */
  canEditLabel: boolean;
  /** 「本体にする」を出すか（保存済みのバリアント / 記事の子で、親が onPromote を渡したとき） */
  canPromote: boolean;
  /** 「このタブを削除」を出すか */
  canRemove: boolean;
  /** 「本体にする」を選べない理由（例: 未保存の変更がある）。あれば項目を無効にして理由を添える */
  promoteDisabledReason?: string | null;
  onEditLabel: () => void;
  onPromote: () => void;
  onRemove: () => void;
}

/**
 * 選択中のタブの「⋯」メニュー。ラベルを編集 / 本体にする / このタブを削除。
 * 項目が 1 つも無ければ何も出さない（本体のタブで編集できないとき等）。
 *
 * 項目を選んだ後はフォーカスを「⋯」へ戻さない（onCloseAutoFocus で止める）:
 * ラベル入力が autoFocus した直後に戻すと入力が blur して確定してしまう。
 * 標準の Radix メニューなので、モーダルを開く前の shield 解放（useMenuOutsideShield.release）は不要
 * （あれはカードの手製シールド用）。
 */
export function ShellTabMenu({
  canEditLabel,
  canPromote,
  canRemove,
  promoteDisabledReason,
  onEditLabel,
  onPromote,
  onRemove
}: Props) {
  const pickedRef = useRef(false);
  if (!canEditLabel && !canPromote && !canRemove) return null;

  const pick = (fn: () => void) => () => {
    pickedRef.current = true;
    fn();
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type='button'
          aria-label='タブのメニュー'
          title='タブのメニュー'
          className='flex size-5 shrink-0 items-center justify-center rounded-sm opacity-75 transition-colors hover:bg-accent hover:opacity-100 data-[state=open]:bg-accent data-[state=open]:opacity-100'
        >
          <MoreHorizontal className='size-3.5' />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align='start'
        onCloseAutoFocus={(e) => {
          if (!pickedRef.current) return;
          pickedRef.current = false;
          e.preventDefault();
        }}
      >
        {canEditLabel && (
          <DropdownMenuItem onSelect={pick(onEditLabel)}>
            <Pencil className='size-4' />
            ラベルを編集
          </DropdownMenuItem>
        )}
        {canPromote && (
          <DropdownMenuItem
            disabled={!!promoteDisabledReason}
            title={promoteDisabledReason ?? undefined}
            onSelect={pick(onPromote)}
          >
            <Repeat2 className='size-4' />
            <span className='flex flex-col'>
              本体にする
              {promoteDisabledReason && (
                <span className='text-xs text-muted-foreground'>{promoteDisabledReason}</span>
              )}
            </span>
          </DropdownMenuItem>
        )}
        {canRemove && (canEditLabel || canPromote) && <DropdownMenuSeparator />}
        {canRemove && (
          <DropdownMenuItem variant='destructive' onSelect={pick(onRemove)}>
            <X className='size-4' />
            このタブを削除
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
