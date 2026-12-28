import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RankingSection } from './RankingSection';
import type { StatsRankingEntry, StatsRankings } from '../../../services/api';

const HOUR = 3_600_000;

function entry(
  contentId: number,
  title: string,
  value: number,
  overrides: Partial<StatsRankingEntry> = {}
): StatsRankingEntry {
  return { contentId, title, contentTypeId: 'manga', value, ...overrides };
}

type RankingData = Pick<StatsRankings, 'entries' | 'hidden' | 'metric'>;

function rankings(entries: StatsRankingEntry[], overrides: Partial<RankingData> = {}): RankingData {
  return { entries, hidden: { contents: 0, value: 0 }, metric: 'time', ...overrides };
}

const TOP_TWO = rankings([entry(1, '進撃の巨人', 2 * HOUR), entry(2, 'ワンピース', 30 * 60_000)]);

const rows = () => screen.getAllByTestId('ranking-row');

describe('RankingSection', () => {
  it('権限が無い節は静かに消す', () => {
    const { container } = render(
      <RankingSection rankings={TOP_TWO} metric='time' onMetricChange={vi.fn()} forbidden />
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('読み込み中はプレースホルダーを出す', () => {
    render(<RankingSection rankings={null} metric='time' onMetricChange={vi.fn()} isLoading />);

    expect(screen.getByTestId('section-skeleton')).toHaveAttribute('aria-hidden', 'true');
  });

  it('取得できなかったときは何も描かない', () => {
    const { container } = render(
      <RankingSection rankings={null} metric='time' onMetricChange={vi.fn()} />
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('順位・タイトル・値を並べる', () => {
    render(<RankingSection rankings={TOP_TWO} metric='time' onMetricChange={vi.fn()} />);

    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('1');
    expect(rows()[0].textContent).toContain('進撃の巨人');
    expect(rows()[0].textContent).toContain('2時間');
    expect(rows()[1].textContent).toContain('30分');
  });

  /** 金額系（price / cost-per-hour）は admin 限定なのでこの節では扱わない */
  it('金額の指標は選ばせない', () => {
    render(<RankingSection rankings={TOP_TWO} metric='time' onMetricChange={vi.fn()} />);

    const group = screen.getByRole('group', { name: '指標' });
    expect(group.textContent).toBe('閲覧時間閲覧回数容量長さ');
  });

  it('指標を押すと親へ通知する（選択中は通知しない）', async () => {
    const user = userEvent.setup();
    const onMetricChange = vi.fn();
    render(<RankingSection rankings={TOP_TWO} metric='time' onMetricChange={onMetricChange} />);

    await user.click(screen.getByRole('button', { name: '容量' }));
    await user.click(screen.getByRole('button', { name: '閲覧時間' }));

    expect(onMetricChange).toHaveBeenCalledTimes(1);
    expect(onMetricChange).toHaveBeenCalledWith('bytes');
  });

  /**
   * 指標を押した直後は「新しい指標 + 古いデータ」で1回描画される（取得中も前回値を保持するため）。
   * 単位は手元のデータが何であるかで決まるので、応答のこだま（rankings.metric）に従う。
   */
  it('値の単位は応答の指標に従う', () => {
    render(
      <RankingSection
        rankings={rankings([entry(1, '進撃の巨人', 2 * HOUR)], { metric: 'time' })}
        metric='bytes'
        onMetricChange={vi.fn()}
      />
    );

    expect(rows()[0].textContent).toContain('2時間');
  });

  it('指標ごとに値を整形する', () => {
    const { rerender } = render(
      <RankingSection
        rankings={rankings([entry(1, '作品', 42)], { metric: 'count' })}
        metric='count'
        onMetricChange={vi.fn()}
      />
    );
    expect(rows()[0].textContent).toContain('42回');

    rerender(
      <RankingSection
        rankings={rankings([entry(1, '作品', 1024 ** 3)], { metric: 'bytes' })}
        metric='bytes'
        onMetricChange={vi.fn()}
      />
    );
    expect(rows()[0].textContent).toContain('1.00 GB');
  });

  /** 「長さ」は作品固有の尺。ページ / 時間 / 文字のどれかは種別が決める */
  it('長さの単位は作品種別で変える', () => {
    render(
      <RankingSection
        rankings={rankings(
          [
            entry(1, '漫画作品', 180, { contentTypeId: 'manga' }),
            entry(2, '動画作品', HOUR, { contentTypeId: 'video' }),
            entry(3, '小説作品', 50_000, { contentTypeId: 'novel' })
          ],
          { metric: 'size' }
        )}
        metric='size'
        onMetricChange={vi.fn()}
      />
    );

    expect(rows()[0].textContent).toContain('180ページ');
    expect(rows()[1].textContent).toContain('1時間');
    expect(rows()[2].textContent).toContain('50,000文字');
  });

  /** 空でも節ごと消さない（指標を切り替えれば記録が見つかることがある） */
  it('記録が無くても指標の切り替えは残す', () => {
    render(<RankingSection rankings={rankings([])} metric='time' onMetricChange={vi.fn()} />);

    expect(screen.getByText('この期間の記録はありません')).toBeInTheDocument();
    expect(screen.queryAllByTestId('ranking-row')).toHaveLength(0);
    expect(screen.getByRole('group', { name: '指標' })).toBeInTheDocument();
  });

  it('名前を出せない分は件数だけ注記する', () => {
    render(
      <RankingSection
        rankings={rankings([entry(1, '作品', HOUR)], { hidden: { contents: 3, value: HOUR } })}
        metric='time'
        onMetricChange={vi.fn()}
      />
    );

    expect(screen.getByText('ほか3件は表示できません')).toBeInTheDocument();
  });

  it('注記は隠れた作品が無ければ出さない', () => {
    render(<RankingSection rankings={TOP_TWO} metric='time' onMetricChange={vi.fn()} />);

    expect(screen.queryByText(/表示できません/)).not.toBeInTheDocument();
  });

  it('タイトルは省略表示・値は固定幅の等幅数字にする', () => {
    render(<RankingSection rankings={TOP_TWO} metric='time' onMetricChange={vi.fn()} />);

    const title = screen.getByTitle('進撃の巨人');
    expect(title.className).toContain('truncate');
    expect(title.className).toContain('min-w-0');
    expect(title.className).toContain('flex-1');

    const value = screen.getByText('2時間');
    expect(value.className).toContain('tabular-nums');
    expect(value.className).toMatch(/\bw-/);
  });

  it('種別の色を statsLabels から取る', () => {
    render(
      <RankingSection
        rankings={rankings([entry(1, '動画作品', HOUR, { contentTypeId: 'video' })])}
        metric='time'
        onMetricChange={vi.fn()}
      />
    );

    expect(screen.getByTestId('ranking-dot').className).toContain('bg-rose-500');
  });
});
