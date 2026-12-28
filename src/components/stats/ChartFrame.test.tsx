import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { resetRechartsForTest } from '../../utils/chartClient';
import { ChartFrame } from './ChartFrame';

beforeEach(() => {
  resetRechartsForTest();
});

describe('ChartFrame', () => {
  it('読み込み中はプレースホルダーを出す', () => {
    render(
      <ChartFrame height={240}>
        {(recharts) => <div data-testid='chart'>{typeof recharts.LineChart}</div>}
      </ChartFrame>
    );

    expect(screen.getByTestId('chart-frame-placeholder')).toBeInTheDocument();
    expect(screen.queryByTestId('chart')).not.toBeInTheDocument();
  });

  it('読み込み後は recharts を children へ渡す', async () => {
    render(
      <ChartFrame height={240}>
        {(recharts) => (
          <div data-testid='chart'>{Object.keys(recharts).includes('LineChart') ? 'ok' : 'ng'}</div>
        )}
      </ChartFrame>
    );

    await waitFor(() => expect(screen.getByTestId('chart')).toHaveTextContent('ok'));
    expect(screen.queryByTestId('chart-frame-placeholder')).not.toBeInTheDocument();
  });

  /**
   * recharts は遅れて届くので、読み込み前後で枠の高さが変わるとページ全体が跳ねる。
   * 外枠に固定高を持たせ、中身だけを差し替える契約をここで固定する。
   */
  it('読み込み前後で枠の高さが変わらない', async () => {
    render(
      <ChartFrame height={240}>
        {(recharts) => (
          <div data-testid='chart'>{Object.keys(recharts).includes('LineChart') ? 'ok' : 'ng'}</div>
        )}
      </ChartFrame>
    );

    const frame = screen.getByTestId('chart-frame');
    expect(frame).toHaveStyle({ height: '240px' });

    await waitFor(() => expect(screen.getByTestId('chart')).toBeInTheDocument());
    expect(frame).toHaveStyle({ height: '240px' });
  });

  it('プレースホルダーは読み上げ対象から外す', () => {
    render(<ChartFrame height={200}>{() => <div />}</ChartFrame>);

    expect(screen.getByTestId('chart-frame-placeholder')).toHaveAttribute('aria-hidden', 'true');
  });

  it('見出しラベルを添えられる', () => {
    render(
      <ChartFrame height={200} label='閲覧時間の推移'>
        {() => <div />}
      </ChartFrame>
    );

    expect(screen.getByText('閲覧時間の推移')).toBeInTheDocument();
  });
});

describe('ChartFrame（読み込み失敗）', () => {
  afterEach(() => {
    vi.doUnmock('recharts');
    vi.resetModules();
  });

  it('日本語のエラー文言を出して高さは保つ', async () => {
    // 外部依存（recharts の chunk 取得）が落ちるケース。モックするのは外部パッケージだけ
    vi.resetModules();
    vi.doMock('recharts', () => {
      throw new Error('chunk load failed');
    });
    const { ChartFrame: Fresh } = await import('./ChartFrame');

    render(<Fresh height={180}>{() => <div data-testid='chart' />}</Fresh>);

    await waitFor(() =>
      expect(screen.getByText('グラフを表示できませんでした')).toBeInTheDocument()
    );
    expect(screen.getByTestId('chart-frame')).toHaveStyle({ height: '180px' });
    expect(screen.queryByTestId('chart')).not.toBeInTheDocument();
  });
});
