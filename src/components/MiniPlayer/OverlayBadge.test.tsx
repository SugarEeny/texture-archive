import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OverlayBadge } from './OverlayBadge';
import {
  OverlayPlaybackMockProvider,
  createMockOverlayLayer,
  createMockOverlayPlaybackValue
} from '../../test-utils/mockOverlayPlayback';

function renderBadge(count: number, onOpen = vi.fn()) {
  const layers = Array.from({ length: count }, (_, i) =>
    createMockOverlayLayer({ id: `a:${i}:0`, contentId: i })
  );
  render(
    <OverlayPlaybackMockProvider value={createMockOverlayPlaybackValue({ layers })}>
      <OverlayBadge onOpen={onOpen} />
    </OverlayPlaybackMockProvider>
  );
  return onOpen;
}

describe('OverlayBadge', () => {
  it('層が 0 本なら描かない', () => {
    renderBadge(0);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('Provider 外でも throw せず描かない', () => {
    expect(() => render(<OverlayBadge onOpen={vi.fn()} />)).not.toThrow();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('層の数を出し、bg-primary-soft text-primary の丸', () => {
    renderBadge(3);
    const btn = screen.getByRole('button', { name: '重ねている再生を開く' });
    expect(btn).toHaveTextContent('3');
    expect(btn).toHaveClass('rounded-full', 'bg-primary-soft', 'text-primary');
  });

  it('押すと onOpen("overlay")', async () => {
    const onOpen = renderBadge(2);
    await userEvent.click(screen.getByRole('button', { name: '重ねている再生を開く' }));
    expect(onOpen).toHaveBeenCalledWith('overlay');
  });
});
