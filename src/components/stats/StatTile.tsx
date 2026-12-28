import type { LucideIcon } from 'lucide-react';

interface StatTileProps {
  /** 何の数字か（例: 総閲覧時間） */
  label: string;
  /**
   * 表示する値。**整形済みの文字列だけを受ける** —
   * ミリ秒か件数かはタイル側では判断できないので、statsFormat の
   * formatDuration / formatCount / formatPercentValue を呼び出し側で通す。
   */
  value: string;
  /** 値の下に添える補足（内訳・比較など） */
  hint?: string;
  icon?: LucideIcon;
  className?: string;
}

/** 統計ページの数値タイル。意匠は storage の DiskSummaryCard と同じ枠付きカード */
export function StatTile({ label, value, hint, icon: Icon, className }: StatTileProps) {
  return (
    <div className={`rounded-lg border border-border bg-card p-4 ${className ?? ''}`}>
      <div className='flex items-center gap-1.5 text-xs text-muted-foreground'>
        {Icon && <Icon size={14} className='shrink-0' />}
        <span className='truncate'>{label}</span>
      </div>
      {/* 桁数が変わっても横位置がぶれないよう等幅数字にする（タイルを並べたときに効く） */}
      <div className='mt-1 text-2xl leading-tight font-semibold tabular-nums'>{value}</div>
      {hint && <p className='mt-1 text-xs text-muted-foreground'>{hint}</p>}
    </div>
  );
}
