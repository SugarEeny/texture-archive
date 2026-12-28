import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { PlanThumb } from './PlanThumb';

describe('PlanThumb', () => {
  it('画像があれば alt 空・lazy の img を出す', () => {
    const { container } = render(<PlanThumb src='/api/inbox/plans/1/image?v=abc' />);
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('src', '/api/inbox/plans/1/image?v=abc');
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('loading', 'lazy');
  });

  it('画像が無ければ img を出さず、箱は同じ寸法のまま', () => {
    const { container } = render(<PlanThumb src={null} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.firstElementChild).toHaveClass('h-10', 'w-16');
  });

  it('読み込みに失敗したら img をやめてアイコンの箱にする', () => {
    const { container } = render(<PlanThumb src='/x.png' />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(container.firstElementChild).toHaveClass('h-10', 'w-16');
  });
});
