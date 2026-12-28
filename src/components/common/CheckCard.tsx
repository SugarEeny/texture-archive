import type { ReactNode } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

interface Props {
  id: string;
  /** 主のラベル。value があるときは小さな見出しに退く */
  label: string;
  /** 値。あるときはこちらが主役で、1 行に収める（行の高さを揃えるため） */
  value?: string;
  /** ラベルの下に添える補足（「追加のみ」など） */
  note?: string;
  /** note の文字色。既定は控えめな `muted`。エラー理由を出すときは `destructive` */
  noteTone?: 'muted' | 'destructive' | 'warning';
  /** 置き換わる側の旧値。取り消し線で value の前に出す（持ち主の入れ替え） */
  previous?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  /** ラベルを 12px にする（密な一覧の子項目向け） */
  dense?: boolean;
  /** 行の右端（`ml-auto`）に置く。件数などの付帯情報 */
  trailing?: ReactNode;
  /** グリッドの配置など、箱そのものへの追加クラス */
  className?: string;
}

const NOTE_TONE_CLASS = {
  muted: 'text-muted-foreground',
  destructive: 'text-destructive',
  warning: 'text-warning'
} as const;

/**
 * チェックのカード。`ChoiceCardGroup`（Choice Card）の一段小さい版で、押す領域をカード全体に広げる。
 * 角丸 8px / 高さ 40px〜。選択中は面 `--primary-soft` + 文字 `--primary` で、それ以上は足さない
 * （design_system §6）。面はチェックの `data-state` から CSS で導くので、状態の二重管理はしない。
 *
 * 取り込みダイアログの「そのまま入る」と一括反映の「反映する項目」が共用する。
 */
export function CheckCard({
  id,
  label,
  value,
  note,
  noteTone = 'muted',
  previous,
  checked,
  onCheckedChange,
  disabled,
  dense,
  trailing,
  className
}: Props) {
  return (
    <Label
      htmlFor={id}
      className={cn(
        'flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg border border-border px-3 py-2 font-normal transition-colors hover:bg-accent has-data-[state=checked]:bg-primary-soft has-data-[state=checked]:text-primary',
        disabled && 'pointer-events-none opacity-45',
        className
      )}
    >
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onCheckedChange(next === true)}
        // ラベル要素には値も併記するので、チェックボックス自身は項目名だけを名乗る
        aria-label={label}
        className='shrink-0'
      />
      <span className='flex min-w-0 flex-col'>
        {value === undefined ? (
          <span className={cn('font-medium', dense ? 'text-xs' : 'text-sm')}>{label}</span>
        ) : (
          <>
            <span className='text-[11px] font-medium text-muted-foreground'>{label}</span>
            <span className='truncate text-xs font-medium'>
              {previous && (
                <span className='mr-1.5 font-normal text-muted-foreground line-through'>
                  {previous}
                </span>
              )}
              {value}
            </span>
          </>
        )}
        {note && (
          <span className={cn('text-[11px] font-medium', NOTE_TONE_CLASS[noteTone])}>{note}</span>
        )}
      </span>
      {trailing && <span className='ml-auto shrink-0'>{trailing}</span>}
    </Label>
  );
}
