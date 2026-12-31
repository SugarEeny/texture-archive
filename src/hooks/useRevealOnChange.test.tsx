import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useRevealOnChange } from './useRevealOnChange';

function Result({ value }: { value: { count: number } | null }) {
  const ref = useRevealOnChange<HTMLParagraphElement>(value);
  return value && <p ref={ref}>{value.count} 件</p>;
}

describe('useRevealOnChange', () => {
  afterEach(() => vi.restoreAllMocks());

  it('結果が出たときと、出し直したときに、見える位置まで動かす', () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    const first = { count: 1 };
    const { rerender } = render(<Result value={null} />);
    expect(scroll).not.toHaveBeenCalled();
    rerender(<Result value={first} />);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.instances[0]).toBe(screen.getByText('1 件'));
    rerender(<Result value={first} />);
    expect(scroll).toHaveBeenCalledTimes(1);
    rerender(<Result value={{ count: 1 }} />);
    expect(scroll).toHaveBeenCalledTimes(2);
  });
});
