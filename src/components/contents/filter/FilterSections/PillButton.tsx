import { cn } from '@/lib/utils';

/**
 * 絞り込みの選択ピル（design_system §6）。
 * - 未選択: muted の面・枠なし。ホバーは「押すと選ばれる」の予告として primary の淡い面（§6.1）
 * - 選択中: primary-soft の面 + primary の文字だけ（枠やバーは足さない）
 * - 無効: opacity .45 のみ（色は変えない）
 */
export function PillButton({
  selected,
  disabled,
  size = 'md',
  onClick,
  children,
  'aria-label': ariaLabel
}: {
  selected: boolean;
  disabled?: boolean;
  /** sm は見出し行の右に置く小さいピル */
  size?: 'sm' | 'md';
  onClick: () => void;
  children: React.ReactNode;
  'aria-label'?: string;
}) {
  return (
    <button
      type='button'
      disabled={disabled}
      onClick={onClick}
      aria-label={ariaLabel}
      aria-pressed={selected}
      className={cn(
        'inline-flex items-center rounded-full px-3 text-xs font-medium transition-colors',
        size === 'sm' ? 'h-6' : 'h-7 max-sm:h-8',
        selected
          ? 'bg-primary-soft font-semibold text-primary'
          : 'bg-muted text-foreground hover:bg-primary/10 hover:text-primary',
        disabled && 'pointer-events-none opacity-45'
      )}
    >
      {children}
    </button>
  );
}
