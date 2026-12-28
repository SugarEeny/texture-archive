import { STATS_PERIODS } from './statsPeriod';
import type { StatsPeriodId } from './statsPeriod';

interface PeriodSelectorProps {
  value: StatsPeriodId;
  /** 選択中の期間を押したときは呼ばれない（同じ範囲での再取得を防ぐ） */
  onChange: (id: StatsPeriodId) => void;
  className?: string;
}

/**
 * 統計ページ共通の期間セレクタ。
 *
 * 範囲（from / to）ではなく id だけを扱う。ページ側が 1 つだけ状態を持ち、
 * `resolvePeriodRange(value)` で作った範囲を全グラフへ配る想定。
 *
 * 見た目は `bg-muted`（凹み面）のトラックに `bg-card`（浮いた面）のつまみを載せる
 * セグメンテッドコントロール。どちらもテーマトークンなのでライト/ダークで自動的に反転する。
 */
export function PeriodSelector({ value, onChange, className }: PeriodSelectorProps) {
  return (
    <div
      role='group'
      aria-label='期間'
      className={`inline-flex gap-0.5 rounded-lg bg-muted p-0.5 ${className ?? ''}`}
    >
      {STATS_PERIODS.map((period) => {
        const selected = period.id === value;
        return (
          <button
            key={period.id}
            type='button'
            aria-pressed={selected}
            onClick={selected ? undefined : () => onChange(period.id)}
            className={`rounded-lg px-3 py-1 text-xs whitespace-nowrap transition-colors ${
              selected
                ? 'bg-card font-medium text-foreground shadow-raised'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            }`}
          >
            {period.label}
          </button>
        );
      })}
    </div>
  );
}
