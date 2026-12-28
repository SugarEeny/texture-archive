import { cn } from '../../lib/utils';

/**
 * 成人向けの印「R18」。面を敷かず意味色（destructive）の文字だけで出す。
 * 名前の横に置く前提で shrink-0（長い名前のほうを省略させる）。
 * 作品画像の帯の上など地が変わる所では、呼び出し側が className で on-art の色を足す。
 */
export function AdultTag({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-5.5 shrink-0 items-center rounded-full px-2 text-[11px] font-semibold text-destructive',
        className
      )}
    >
      R18
    </span>
  );
}
