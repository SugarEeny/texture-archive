import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CalendarHeatmap } from './CalendarHeatmap';
import type { HeatmapDay } from './CalendarHeatmap';

/** 2026-08-10 は月曜。日曜始まりの並びなので先頭に 1 セルの余白が入る */
const MONDAY = '2026-08-10';

function days(values: number[], start = MONDAY): HeatmapDay[] {
  const startMs = Date.parse(`${start}T00:00:00.000Z`);
  return values.map((value, i) => ({
    date: new Date(startMs + i * 86_400_000).toISOString().slice(0, 10),
    value
  }));
}

const levelsOf = () =>
  screen.getAllByTestId('heatmap-cell').map((cell) => cell.getAttribute('data-level'));

describe('CalendarHeatmap', () => {
  it('渡した日数ぶんのセルを日付付きで描く', () => {
    render(<CalendarHeatmap days={days([1, 2, 3])} />);

    const dated = screen.getAllByTestId('heatmap-cell').filter((c) => c.dataset.date);
    expect(dated.map((c) => c.dataset.date)).toEqual(['2026-08-10', '2026-08-11', '2026-08-12']);
  });

  // 週の列を曜日で揃えるため、最初の日の曜日ぶんだけ先頭を空ける（月曜開始なら日曜の 1 マス）
  it('週の頭までを空セルで埋める', () => {
    render(<CalendarHeatmap days={days([1])} />);

    expect(levelsOf()).toEqual(['empty', '4']);
  });

  /**
   * 「その日は 0 だった」と「その日の記録が無い」は別物。
   * 0 は凹み面（bg-muted）で必ず 1 マスとして見え、未記録は塗らない。
   */
  it('値0の日と記録の無い日を区別する', () => {
    render(<CalendarHeatmap days={[{ date: '2026-08-10', value: 0 }]} />);

    const cells = screen.getAllByTestId('heatmap-cell');
    const [padding, zero] = cells;
    expect(padding.getAttribute('data-level')).toBe('empty');
    expect(padding.className).toContain('bg-transparent');
    expect(zero.getAttribute('data-level')).toBe('0');
    expect(zero.className).toContain('bg-muted');
  });

  it('日付が飛んでいる入力は間を未記録で埋める', () => {
    render(
      <CalendarHeatmap
        days={[
          { date: '2026-08-10', value: 5 },
          { date: '2026-08-13', value: 5 }
        ]}
      />
    );

    // 先頭の余白1 + 10日 + 11日/12日（未記録）+ 13日
    expect(levelsOf()).toEqual(['empty', '4', 'empty', 'empty', '4']);
  });

  it('最大値を4段目にして相対的に塗り分ける', () => {
    render(<CalendarHeatmap days={days([1, 2, 3, 4])} />);

    expect(levelsOf().slice(1)).toEqual(['1', '2', '3', '4']);
  });

  it('濃淡は0を含めて5段階に収まる', () => {
    render(<CalendarHeatmap days={days([0, 1, 40, 99, 100])} />);

    for (const level of levelsOf()) {
      expect(['empty', '0', '1', '2', '3', '4']).toContain(level);
    }
  });

  it('全て0でも例外にならず全て0段目になる', () => {
    render(<CalendarHeatmap days={days([0, 0, 0])} />);

    expect(levelsOf().slice(1)).toEqual(['0', '0', '0']);
  });

  it('セルに日付と値をツールチップで添える', () => {
    render(<CalendarHeatmap days={[{ date: '2026-08-10', value: 1234 }]} />);

    expect(screen.getByTitle('2026-08-10 1,234件')).toBeInTheDocument();
  });

  it('値の表記を差し替えられる', () => {
    render(
      <CalendarHeatmap
        days={[{ date: '2026-08-10', value: 3_600_000 }]}
        formatValue={(ms) => `${ms / 3_600_000}時間`}
      />
    );

    expect(screen.getByTitle('2026-08-10 1時間')).toBeInTheDocument();
  });

  // 壊れた日付が 1 件混ざるだけでセル数が爆発しないよう上限を持つ
  it('描く範囲は直近ぶんに打ち切る', () => {
    render(
      <CalendarHeatmap
        days={[
          { date: '2000-01-01', value: 1 },
          { date: '2026-08-10', value: 1 }
        ]}
      />
    );

    const dated = screen.getAllByTestId('heatmap-cell').filter((c) => c.dataset.date);
    expect(dated.length).toBeLessThanOrEqual(1101);
    expect(dated.at(-1)?.dataset.date).toBe('2026-08-10');
    expect(dated[0]?.dataset.date).not.toBe('2000-01-01');
  });

  it('日付として読めない値は捨てる', () => {
    render(<CalendarHeatmap days={[{ date: 'invalid', value: 5 }]} />);

    expect(screen.queryAllByTestId('heatmap-cell')).toHaveLength(0);
  });

  it('凡例で濃淡の向きを示す', () => {
    render(<CalendarHeatmap days={days([1])} />);

    expect(screen.getByText('少')).toBeInTheDocument();
    expect(screen.getByText('多')).toBeInTheDocument();
  });
});
