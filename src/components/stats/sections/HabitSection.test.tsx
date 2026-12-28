import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HabitSection } from './HabitSection';
import type { StatsActivity, StatsActivityBucket } from '../../../services/api';

const HOUR = 3_600_000;

function bucket(key: string, activeMs: number): StatsActivityBucket {
  return {
    key,
    activeMs,
    contentMs: 0,
    sessions: 0,
    countedSessions: 0,
    readPages: 0,
    skimmedPages: 0,
    readChars: 0,
    skimmedChars: 0
  };
}

function daily(
  buckets: StatsActivityBucket[],
  streak: Partial<StatsActivity['streak']> = {}
): Pick<StatsActivity, 'buckets' | 'streak'> {
  return { buckets, streak: { current: 0, longest: 0, lastDay: null, ...streak } };
}

const DAILY = daily([bucket('2026-08-10', HOUR), bucket('2026-08-11', 2 * HOUR)], {
  current: 5,
  longest: 12,
  lastDay: '2026-08-11'
});
const HOURLY = { buckets: [bucket('21', 2 * HOUR), bucket('07', HOUR)] };
const WEEKDAY_HOURLY = { buckets: [bucket('3-21', 2 * HOUR), bucket('0-07', HOUR)] };

const EMPTY_PROPS = { daily: daily([]), hourly: { buckets: [] }, weekdayHourly: { buckets: [] } };

describe('HabitSection', () => {
  it('権限が無い節は静かに消す', () => {
    const { container } = render(
      <HabitSection daily={DAILY} hourly={HOURLY} weekdayHourly={WEEKDAY_HOURLY} forbidden />
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('読み込み中はプレースホルダーを出す', () => {
    render(<HabitSection daily={null} hourly={null} weekdayHourly={null} isLoading />);

    expect(screen.getByTestId('section-skeleton')).toHaveAttribute('aria-hidden', 'true');
  });

  it('取得できなかったときは何も描かない', () => {
    const { container } = render(<HabitSection daily={null} hourly={null} weekdayHourly={null} />);

    expect(container).toBeEmptyDOMElement();
  });

  /**
   * 閲覧サマリーが「記録がありません」を既に出す節なので、
   * 習慣の節まで空メッセージを重ねない（storage の OrphanWarning と同じく丸ごと消す）。
   */
  it('記録がまったく無ければ節ごと消す', () => {
    const { container } = render(<HabitSection {...EMPTY_PROPS} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('日別の閲覧時間をヒートマップで出す', () => {
    render(<HabitSection daily={DAILY} hourly={HOURLY} weekdayHourly={WEEKDAY_HOURLY} />);

    const dated = screen.getAllByTestId('heatmap-cell').filter((cell) => cell.dataset.date);
    expect(dated.map((cell) => cell.dataset.date)).toEqual(['2026-08-10', '2026-08-11']);
    expect(screen.getByTitle('2026-08-11 2時間')).toBeInTheDocument();
  });

  it('連続日数を現在と最長で出す', () => {
    render(<HabitSection daily={DAILY} hourly={HOURLY} weekdayHourly={WEEKDAY_HOURLY} />);

    expect(screen.getByText('5日')).toBeInTheDocument();
    expect(screen.getByText('12日')).toBeInTheDocument();
    expect(screen.getByText('2026-08-11')).toBeInTheDocument();
  });

  it('最終閲覧日が無ければその行を出さない', () => {
    render(
      <HabitSection
        daily={daily([bucket('2026-08-10', HOUR)], { current: 1, longest: 1 })}
        hourly={null}
        weekdayHourly={null}
      />
    );

    expect(screen.queryByText('最終閲覧')).not.toBeInTheDocument();
  });

  it('時間帯を24時間ぶんの棒で出す', () => {
    render(<HabitSection daily={DAILY} hourly={HOURLY} weekdayHourly={WEEKDAY_HOURLY} />);

    expect(screen.getAllByTestId('hour-clock-bar')).toHaveLength(24);
    expect(screen.getByTitle('21時 2時間')).toBeInTheDocument();
    expect(screen.getByTitle('12時 0秒')).toBeInTheDocument();
  });

  it('時間帯の記録が無ければ時計を出さない', () => {
    render(<HabitSection daily={DAILY} hourly={{ buckets: [] }} weekdayHourly={WEEKDAY_HOURLY} />);

    expect(screen.queryAllByTestId('hour-clock-bar')).toHaveLength(0);
  });

  it('曜日×時間帯を7行24列の格子で出す', () => {
    render(<HabitSection daily={DAILY} hourly={HOURLY} weekdayHourly={WEEKDAY_HOURLY} />);

    expect(screen.getAllByTestId('weekday-hour-cell')).toHaveLength(168);
    const peak = screen.getByTitle('水曜 21時 2時間');
    expect(peak.dataset.level).toBe('4');
    expect(screen.getByTitle('日曜 7時 1時間').dataset.level).toBe('2');
  });

  it('曜日×時間帯の記録が無ければ格子を出さない', () => {
    render(<HabitSection daily={DAILY} hourly={HOURLY} weekdayHourly={{ buckets: [] }} />);

    expect(screen.queryAllByTestId('weekday-hour-cell')).toHaveLength(0);
  });

  /** サーバーが返すキーは `weekday-hour`。読めないキーで格子が崩れないようにする */
  it('読めないキーは捨てる', () => {
    render(
      <HabitSection
        daily={daily([])}
        hourly={{ buckets: [] }}
        weekdayHourly={{ buckets: [bucket('9-99', HOUR), bucket('x', HOUR)] }}
      />
    );

    expect(screen.queryAllByTestId('weekday-hour-cell')).toHaveLength(0);
  });

  it('記録が一部だけでも残りの内訳を出す', () => {
    render(<HabitSection daily={daily([])} hourly={HOURLY} weekdayHourly={{ buckets: [] }} />);

    expect(screen.getAllByTestId('hour-clock-bar')).toHaveLength(24);
    expect(screen.queryAllByTestId('heatmap-cell')).toHaveLength(0);
  });
});
