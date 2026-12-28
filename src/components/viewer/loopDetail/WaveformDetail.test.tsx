import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WaveformPeaks } from '@/types/waveform';
import { resetWaveformWindowForTest } from '@/hooks/viewer/useWaveformWindow';
import { WaveformDetail } from './WaveformDetail';

const getPeaksWindow = vi.fn();
vi.mock('@/services/api/waveformApi', () => ({
  getPeaksWindow: (...a: unknown[]) => getPeaksWindow(...a)
}));

// 10ms 刻み（粗い段）。表示を 1 秒に絞ると 1 画素 1.6ms になり窓が要る
const coarse: WaveformPeaks[] = [
  { startSec: 0, bucketSec: 0.01, data: new Int8Array(2000).fill(40) }
];

function setup(width: number) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width,
    height: 120
  } as DOMRect);
  const ctx = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    fillStyle: '',
    globalAlpha: 1
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D
  );
  return ctx;
}

describe('WaveformDetail', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    getPeaksWindow.mockReset();
    getPeaksWindow.mockReturnValue(new Promise(() => {}));
    resetWaveformWindowForTest();
  });

  it('全体の段で足りる広さなら窓を取らずに描く', () => {
    const ctx = setup(100);
    render(
      <WaveformDetail
        contentId={1}
        levels={coarse}
        view={{ startSec: 0, spanSec: 20 }}
        range={{ a: 2, b: 10 }}
        duration={20}
        update={vi.fn()}
      />
    );
    expect(ctx.setTransform).toHaveBeenCalled();
    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(50);
    expect(getPeaksWindow).not.toHaveBeenCalled();
  });

  it('getContext が null でも落ちない', () => {
    setup(100);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(() =>
      render(
        <WaveformDetail
          contentId={1}
          levels={coarse}
          view={{ startSec: 0, spanSec: 20 }}
          range={null}
          duration={20}
          update={vi.fn()}
        />
      )
    ).not.toThrow();
  });

  it('拡大して粗さが足りなければ窓を要求する', async () => {
    vi.useFakeTimers();
    setup(1000);
    render(
      <WaveformDetail
        contentId={7}
        levels={coarse}
        view={{ startSec: 5, spanSec: 1 }}
        range={null}
        duration={20}
        update={vi.fn()}
      />
    );
    await vi.advanceTimersByTimeAsync(300);
    vi.useRealTimers();
    expect(getPeaksWindow).toHaveBeenCalledTimes(1);
    expect(getPeaksWindow.mock.calls[0][0]).toBe(7);
  });

  it('onRangeChange があれば A/B ハンドルを出し、無ければ出さない', () => {
    setup(100);
    const { rerender } = render(
      <WaveformDetail
        contentId={1}
        levels={coarse}
        view={{ startSec: 0, spanSec: 20 }}
        range={{ a: 2, b: 10 }}
        duration={20}
        update={vi.fn()}
        onRangeChange={vi.fn()}
      />
    );
    expect(screen.getByTestId('waveform-handle-a')).toBeTruthy();
    expect(screen.getByTestId('waveform-handle-b')).toBeTruthy();
    rerender(
      <WaveformDetail
        contentId={1}
        levels={coarse}
        view={{ startSec: 0, spanSec: 20 }}
        range={{ a: 2, b: 10 }}
        duration={20}
        update={vi.fn()}
      />
    );
    expect(screen.queryByTestId('waveform-handle-a')).toBeNull();
  });
});
