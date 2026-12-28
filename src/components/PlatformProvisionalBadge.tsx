import { cn } from '@/lib/utils';

/**
 * プラットフォームの「仮登録」の印。拡張の投函から自動で作られ、人がまだ確認していない行に付ける。
 * 色は design_system の「確認が要る」= `--warning` の枠（面は塗らない）。
 * className は高さの上書き用（text-sm の行に並べると既定の h-5.5 が行を 2px 押し広げる）
 */
export function PlatformProvisionalBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-5.5 shrink-0 items-center whitespace-nowrap rounded-full border border-warning px-2 text-[11px] font-medium text-warning',
        className
      )}
    >
      仮登録
    </span>
  );
}
