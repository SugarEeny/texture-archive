import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { loadRecharts } from '../../utils/chartClient';
import type { Recharts } from '../../utils/chartClient';

interface ChartFrameProps {
  /**
   * 枠の高さ（px）。読み込み前後で必ず同じ値を使い、レイアウトシフトを起こさない。
   * recharts の ResponsiveContainer は親の高さを必要とするので、ここが唯一の高さの出どころ。
   */
  height: number;
  /** recharts が届いてから呼ばれる。届く前は評価されない（静的 import を避けるため） */
  children: (recharts: Recharts) => ReactNode;
  /** 枠の上に出す小見出し */
  label?: string;
  className?: string;
}

type LoadState = { recharts: Recharts | null; failed: boolean };

/**
 * recharts の遅延ロードを吸収する枠。
 *
 * recharts は gzip 100KB 級なので `.claude/rules/react-performance.md` に従い
 * `src/utils/chartClient.ts` の動的 import 経由でしか触らない。統計ページには
 * グラフが何枚も並ぶが、chartClient がモジュールレベルで Promise を dedup するため
 * 各 ChartFrame が素直に呼んで構わない。
 *
 * 高さは常に props の height で固定し、中身（プレースホルダー / エラー / グラフ）だけを
 * 差し替える。ページシェルを先に描いてから重量物を後追いする形なので、
 * ここで高さが変わると読み込み完了のたびにページが跳ねる。
 */
export function ChartFrame({ height, children, label, className }: ChartFrameProps) {
  const [state, setState] = useState<LoadState>({ recharts: null, failed: false });

  useEffect(() => {
    let cancelled = false;
    loadRecharts().then(
      (recharts) => {
        if (!cancelled) setState({ recharts, failed: false });
      },
      () => {
        // グラフが出ないだけでページは使えるべきなので、握り潰して枠内に閉じ込める
        if (!cancelled) setState({ recharts: null, failed: true });
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className={className}>
      {label && <h3 className='mb-2 text-sm font-medium'>{label}</h3>}
      <div data-testid='chart-frame' style={{ height }} className='w-full'>
        <FrameBody state={state}>{children}</FrameBody>
      </div>
    </div>
  );
}

function FrameBody({
  state,
  children
}: {
  state: LoadState;
  children: (recharts: Recharts) => ReactNode;
}) {
  if (state.recharts) return <>{children(state.recharts)}</>;

  if (state.failed) {
    return (
      <div className='flex h-full w-full items-center justify-center rounded-lg border border-border bg-card px-4 text-center text-sm text-muted-foreground'>
        グラフを表示できませんでした
      </div>
    );
  }

  // 塗りは bg-muted（凹み面）+ animate-pulse。ContentListSkeleton と同じ流儀
  return (
    <div
      data-testid='chart-frame-placeholder'
      aria-hidden='true'
      className='h-full w-full animate-pulse rounded-lg bg-muted'
    />
  );
}
