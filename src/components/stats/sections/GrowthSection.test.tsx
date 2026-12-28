import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { resetRechartsForTest } from '../../../utils/chartClient';
import { GrowthSection } from './GrowthSection';
import type { StatsGrowthPoint } from '../../../services/api';

const GB = 1024 ** 3;

function point(month: string, overrides: Partial<StatsGrowthPoint> = {}): StatsGrowthPoint {
  return { month, added: 0, addedBytes: 0, total: 0, totalBytes: 0, ...overrides };
}

const GROWTH = [
  point('2026-06', { added: 10, addedBytes: GB, total: 10, totalBytes: GB }),
  point('2026-07', { added: 20, addedBytes: 2 * GB, total: 30, totalBytes: 3 * GB })
];

beforeEach(() => {
  // recharts は動的 import + モジュールレベル Promise キャッシュなので毎回捨てる
  resetRechartsForTest();
});

describe('GrowthSection', () => {
  it('権限が無い節は静かに消す', () => {
    const { container } = render(<GrowthSection library={{ growth: GROWTH }} forbidden />);

    expect(container).toBeEmptyDOMElement();
  });

  it('読み込み中はプレースホルダーを出す', () => {
    render(<GrowthSection library={null} isLoading />);

    expect(screen.getByTestId('section-skeleton')).toHaveAttribute('aria-hidden', 'true');
  });

  it('取得できなかったときは何も描かない', () => {
    const { container } = render(<GrowthSection library={null} />);

    expect(container).toBeEmptyDOMElement();
  });

  /** 空配列でグラフ枠だけ出すと「軸だけの空グラフ」になる。枠ごと出さない */
  it('成長の記録が無ければグラフ枠を出さない', () => {
    render(<GrowthSection library={{ growth: [] }} />);

    expect(screen.getByText('作品がまだありません')).toBeInTheDocument();
    expect(screen.queryByTestId('chart-frame')).not.toBeInTheDocument();
  });

  it('累計と期間の増加をグラフに添える', () => {
    render(<GrowthSection library={{ growth: GROWTH }} />);

    expect(screen.getByTestId('chart-frame')).toBeInTheDocument();
    expect(screen.getByText('累計 30件')).toBeInTheDocument();
    expect(screen.getByText('増加 +30件')).toBeInTheDocument();
  });

  it('容量へ切り替えるとサマリがバイト表記になる', async () => {
    const user = userEvent.setup();
    render(<GrowthSection library={{ growth: GROWTH }} />);

    await user.click(screen.getByRole('button', { name: '容量' }));

    expect(screen.getByText('累計 3.00 GB')).toBeInTheDocument();
    expect(screen.getByText('増加 +3.00 GB')).toBeInTheDocument();
  });

  /** 読み込み前後で高さが変わるとページが跳ねる（ChartFrame の契約をここでも守る） */
  it('recharts の到着前後で枠の高さを保つ', async () => {
    render(<GrowthSection library={{ growth: GROWTH }} />);

    const frame = screen.getByTestId('chart-frame');
    const height = frame.style.height;
    expect(height).not.toBe('');

    await waitFor(() =>
      expect(screen.queryByTestId('chart-frame-placeholder')).not.toBeInTheDocument()
    );
    expect(screen.getByTestId('chart-frame').style.height).toBe(height);
  });

  it('月が1点しか無くてもグラフを出す', () => {
    render(<GrowthSection library={{ growth: [point('2026-07', { added: 5, total: 5 })] }} />);

    expect(screen.getByTestId('chart-frame')).toBeInTheDocument();
    expect(screen.getByText('累計 5件')).toBeInTheDocument();
  });
});
