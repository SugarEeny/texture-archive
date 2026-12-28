import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandSpinner } from './BrandSpinner';

const root = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[data-slot="brand-spinner"]')!;
const cells = (container: HTMLElement) =>
  container.querySelectorAll('[data-slot="brand-spinner-cell"]');

describe('BrandSpinner', () => {
  it('48px 以上はロゴの升目 9 個と輪を出す', () => {
    const { container } = render(<BrandSpinner size={48} />);
    expect(root(container).dataset.variant).toBe('full');
    expect(cells(container)).toHaveLength(9);
    expect(container.querySelectorAll('svg')).toHaveLength(1);
  });

  // 32px 以下で升目まで出すと何が動いているか読めない（ユーザーの判断で輪だけにした）
  it.each([24, 28, 32])('%ipx はロゴと同じ平たい輪だけを出す', (size) => {
    const { container } = render(<BrandSpinner size={size} />);
    expect(root(container).dataset.variant).toBe('flat');
    expect(cells(container)).toHaveLength(0);
  });

  it.each([11, 16, 20])('%ipx は少し起こした輪だけを出す', (size) => {
    const { container } = render(<BrandSpinner size={size} />);
    expect(root(container).dataset.variant).toBe('raised');
    expect(cells(container)).toHaveLength(0);
  });

  it('指定した大きさの正方形で描き、色などの class を外枠へ渡す', () => {
    const { container } = render(<BrandSpinner size={14} className='text-muted-foreground' />);
    expect(root(container).style.width).toBe('14px');
    expect(root(container).style.height).toBe('14px');
    expect(root(container)).toHaveClass('text-muted-foreground');
  });

  it('既定では読み上げから外し、label を渡すとその名前の画像として読ませる', () => {
    const { container, rerender } = render(<BrandSpinner size={16} />);
    expect(root(container)).toHaveAttribute('aria-hidden', 'true');

    rerender(<BrandSpinner size={16} label='読み込み中' />);
    expect(screen.getByRole('img', { name: '読み込み中' })).toBe(root(container));
    expect(root(container)).not.toHaveAttribute('aria-hidden');
  });

  it('paused のときは止めて見せる（待っているだけで進んでいない行に使う）', () => {
    const { container, rerender } = render(<BrandSpinner size={16} />);
    expect(root(container)).not.toHaveAttribute('data-paused');

    rerender(<BrandSpinner size={16} paused />);
    expect(root(container)).toHaveAttribute('data-paused', 'true');
  });

  it('data-testid などの属性を外枠へ渡す', () => {
    const { container } = render(<BrandSpinner size={16} data-testid='loading-spinner' />);
    expect(screen.getByTestId('loading-spinner')).toBe(root(container));
  });
});
