import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createMockAudioQueueItem } from '../../../test-utils/mockAudioQueue';
import type { UseLoopRangeResult } from '../../../hooks/viewer/useLoopRange';
import { AudioLoopDetail } from './AudioLoopDetail';

vi.mock('../../../services/api/waveformApi', () => ({
  getPeaks: vi.fn(() => Promise.resolve({ status: 'unsupported' })),
  getPeaksFile: vi.fn(),
  getPeaksWindow: vi.fn(() => new Promise(() => {})),
  getLoopSeamUrl: () => '/seam.wav'
}));

function makeLoop(range: UseLoopRangeResult['range']): UseLoopRangeResult {
  return {
    range,
    toggle: vi.fn(),
    startFromBookmark: vi.fn(),
    nudge: vi.fn(),
    clear: vi.fn(),
    noteWrap: vi.fn()
  };
}

const LOOPING = { phase: 'looping' as const, a: 10, b: 27.564, count: 0 };

describe('AudioLoopDetail', () => {
  it('今鳴っている項目の作品名・トラック名で開き、反映で startFromBookmark(ms, ms) を呼ぶ', async () => {
    const loop = makeLoop(LOOPING);
    const onClose = vi.fn();
    // URL の作品（7）ではなく今鳴っている別作品（42）が対象
    const item = createMockAudioQueueItem(42, 3, { fileName: '03.mp3', contentTitle: '別の作品' });
    render(<AudioLoopDetail open onClose={onClose} currentItem={item} duration={60} loop={loop} />);
    expect(await screen.findByText(/別の作品/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '区間を反映' }));
    expect(loop.startFromBookmark).toHaveBeenCalledWith(10000, 27564);
    expect(onClose).toHaveBeenCalled();
  });

  it('ループが確定していない・長さが不明なら何も描かない', () => {
    const item = createMockAudioQueueItem(7, 0);
    const off = { phase: 'off' as const, a: null, b: null, count: 0 };
    const { container, rerender } = render(
      <AudioLoopDetail
        open
        onClose={vi.fn()}
        currentItem={item}
        duration={60}
        loop={makeLoop(off)}
      />
    );
    expect(container.firstChild).toBeNull();
    rerender(
      <AudioLoopDetail
        open
        onClose={vi.fn()}
        currentItem={item}
        duration={0}
        loop={makeLoop(LOOPING)}
      />
    );
    expect(screen.queryByRole('button', { name: '区間を反映' })).not.toBeInTheDocument();
  });
});
