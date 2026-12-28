import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout';
import { LoopFramePair } from './LoopFramePair';

vi.mock('@/hooks/useIsMobileLayout', () => ({ useIsMobileLayout: vi.fn(() => false) }));

function setup() {
  const nudge = vi.fn();
  render(
    <LoopFramePair contentId={5} fileIndex={0} fps={30} draft={{ a: 1, b: 5 }} nudge={nudge} />
  );
  return { nudge };
}

describe('LoopFramePair', () => {
  beforeEach(() => {
    vi.mocked(useIsMobileLayout).mockReturnValue(false);
  });

  it('A のコマ番号は frameAt、B は直前コマ（境界ちょうどなら 1 つ前）', () => {
    setup();
    expect(screen.getByText('#30 @30fps')).toBeTruthy();
    expect(screen.getByText('直前コマ #149 @30fps')).toBeTruthy();
  });

  it('戻りの矢印の案内文を出し、A が左・B が右に並ぶ', () => {
    setup();
    expect(screen.getByText('B の終わり → A へ戻る')).toBeTruthy();
    const cards = screen
      .getByTestId('loop-frame-pair')
      .querySelectorAll('[data-testid^=loop-frame-card]');
    expect(cards[0].getAttribute('data-testid')).toBe('loop-frame-card-a');
    expect(cards[1].getAttribute('data-testid')).toBe('loop-frame-card-b');
  });

  it('±1 コマが端つきで nudge を呼ぶ', () => {
    const { nudge } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'B を 1 コマ進める' }));
    expect(nudge).toHaveBeenCalledWith('b', 1);
    fireEvent.click(screen.getByRole('button', { name: 'A を 1 コマ戻す' }));
    expect(nudge).toHaveBeenCalledWith('a', -1);
  });

  it('SP は列レイアウト（サムネ上・情報下）になる', () => {
    vi.mocked(useIsMobileLayout).mockReturnValue(true);
    setup();
    const a = screen.getByTestId('loop-frame-card-a');
    expect(a.className).toContain('flex-col');
    expect(a.firstElementChild?.querySelector('span')?.textContent).toBe('A');
  });
});
