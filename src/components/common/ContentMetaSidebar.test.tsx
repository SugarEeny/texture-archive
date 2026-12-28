import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ContentMetaSidebar } from './ContentMetaSidebar';

describe('ContentMetaSidebar', () => {
  it('プラットフォーム名を表示する', () => {
    render(<ContentMetaSidebar score={null} platformName='サンプルストアA' />);
    expect(screen.getByText('サンプルストアA')).toBeInTheDocument();
  });

  it('プラットフォーム名が空のとき表示しない', () => {
    const { container } = render(<ContentMetaSidebar score={null} />);
    expect(container.querySelector('[data-testid="platform-name"]')).toBeNull();
  });

  it('価格(JPY)を ¥ 記号付きで表示する', () => {
    render(<ContentMetaSidebar score={null} price={1980} currency='JPY' />);
    expect(screen.getByText('¥1,980')).toBeInTheDocument();
  });

  it('USD 価格を $ 記号付きで表示する', () => {
    render(<ContentMetaSidebar score={null} price={9.99} currency='USD' />);
    expect(screen.getByText('$9.99')).toBeInTheDocument();
  });

  it('価格が null のとき価格行を表示しない', () => {
    const { container } = render(<ContentMetaSidebar score={null} />);
    expect(container.querySelector('[data-testid="price"]')).toBeNull();
  });

  it('subscriptionTier を表示する', () => {
    render(<ContentMetaSidebar score={null} subscriptionTier='プレミアム' />);
    expect(screen.getByText('プレミアム')).toBeInTheDocument();
  });

  it('スコアがある場合は StarRating の星 SVG を表示する', () => {
    const { container } = render(<ContentMetaSidebar score={4} />);
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThanOrEqual(5);
  });

  it('スコアが null でも評価エリアは表示される(空高さ)', () => {
    const { container } = render(<ContentMetaSidebar score={null} />);
    expect(container.querySelector('[data-testid="score-area"]')).toBeInTheDocument();
  });

  it('addedAt を YYYY-MM-DD 形式で表示する', () => {
    render(<ContentMetaSidebar score={null} addedAt='2025-01-10T00:00:00.000Z' />);
    expect(screen.getByText('2025-01-10')).toBeInTheDocument();
  });

  it('addedAt が null のとき表示しない', () => {
    const { container } = render(<ContentMetaSidebar score={null} addedAt={null} />);
    expect(container.querySelector('[data-testid="added-at"]')).toBeNull();
  });

  // ゴミ箱では「いつ入れたか」より「いつ消したか」の方が判断材料になるので下端を差し替える
  it('deletedAt があれば追加日の代わりに削除日を表示する', () => {
    const { container } = render(
      <ContentMetaSidebar
        score={null}
        addedAt='2025-01-10T00:00:00.000Z'
        deletedAt='2025-03-04T00:00:00.000Z'
      />
    );
    expect(screen.getByText('2025-03-04')).toBeInTheDocument();
    expect(screen.queryByText('2025-01-10')).toBeNull();
    expect(container.querySelector('[data-testid="deleted-at"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="added-at"]')).toBeNull();
  });

  it('価格・評価は中央グループに含まれる', () => {
    const { container } = render(
      <ContentMetaSidebar score={4} price={980} addedAt='2025-01-10T00:00:00.000Z' />
    );
    const centerGroup = container.querySelector('[data-testid="center-group"]');
    expect(centerGroup).toBeTruthy();
    expect(centerGroup?.querySelector('[data-testid="score-area"]')).toBeTruthy();
    expect(centerGroup?.querySelector('[data-testid="price"]')).toBeTruthy();
  });
});
