import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WaveformPeaks } from '@/types/waveform';
import { WaveformMinimap } from './WaveformMinimap';

const levels: WaveformPeaks[] = [{ startSec: 0, bucketSec: 1, data: new Int8Array(200).fill(50) }];

function mockLayout(width: number) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: width,
    bottom: 24,
    width,
    height: 24,
    toJSON: () => ({})
  });
}

describe('WaveformMinimap', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockLayout(100);
    // 共通 setup の getContext は drawImage しか持たないので、描画に要る面を足した偽物に差し替える
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      fillStyle: '',
      globalAlpha: 1
    } as unknown as CanvasRenderingContext2D);
  });

  it('表示範囲の枠を位置と幅の割合で描き、aria-label を付ける', () => {
    render(
      <WaveformMinimap
        levels={levels}
        duration={100}
        view={{ startSec: 20, spanSec: 10 }}
        range={null}
        onViewChange={vi.fn()}
      />
    );
    const frame = screen.getByRole('slider', { name: /表示範囲/ });
    expect(frame.style.left).toBe('20%');
    expect(frame.style.width).toBe('10%');
  });

  it('getContext が null でも落ちず、描画しない', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(() =>
      render(
        <WaveformMinimap
          levels={levels}
          duration={100}
          view={{ startSec: 0, spanSec: 100 }}
          range={{ a: 10, b: 20 }}
          onViewChange={vi.fn()}
        />
      )
    ).not.toThrow();
  });

  it('偽の ctx に波形を描く', () => {
    const fillRect = vi.fn();
    const ctx = {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      fillRect,
      fillStyle: '',
      globalAlpha: 1
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      ctx as unknown as CanvasRenderingContext2D
    );
    render(
      <WaveformMinimap
        levels={levels}
        duration={100}
        view={{ startSec: 0, spanSec: 100 }}
        range={{ a: 10, b: 20 }}
        onViewChange={vi.fn()}
      />
    );
    expect(ctx.setTransform).toHaveBeenCalled();
    expect(fillRect.mock.calls.length).toBeGreaterThan(2);
  });

  it('地を押すとその時刻が表示の中央になる', () => {
    const onViewChange = vi.fn();
    render(
      <WaveformMinimap
        levels={levels}
        duration={100}
        view={{ startSec: 0, spanSec: 10 }}
        range={null}
        onViewChange={onViewChange}
      />
    );
    fireEvent.pointerDown(screen.getByTestId('waveform-minimap'), { clientX: 50 });
    expect(onViewChange).toHaveBeenCalledWith({ startSec: 45, spanSec: 10 });
  });

  it('枠のドラッグで表示位置を動かし、地のクリックにはならない', () => {
    const onViewChange = vi.fn();
    render(
      <WaveformMinimap
        levels={levels}
        duration={100}
        view={{ startSec: 20, spanSec: 10 }}
        range={null}
        onViewChange={onViewChange}
      />
    );
    const frame = screen.getByRole('slider');
    fireEvent.pointerDown(frame, { clientX: 25, pointerId: 1 });
    fireEvent.pointerMove(frame, { clientX: 35, pointerId: 1 });
    expect(onViewChange).toHaveBeenCalledTimes(1);
    expect(onViewChange).toHaveBeenCalledWith({ startSec: 30, spanSec: 10 });
    fireEvent.pointerUp(frame, { pointerId: 1 });
    fireEvent.pointerMove(frame, { clientX: 60, pointerId: 1 });
    expect(onViewChange).toHaveBeenCalledTimes(1);
  });

  it('枠は ←→ キーで表示幅の 10% ずつ動き、Shift で 1 画面分動く', () => {
    const onViewChange = vi.fn();
    render(
      <WaveformMinimap
        levels={levels}
        duration={100}
        view={{ startSec: 20, spanSec: 10 }}
        range={null}
        onViewChange={onViewChange}
      />
    );
    const frame = screen.getByRole('slider');
    fireEvent.keyDown(frame, { key: 'ArrowRight' });
    expect(onViewChange).toHaveBeenLastCalledWith({ startSec: 21, spanSec: 10 });
    fireEvent.keyDown(frame, { key: 'ArrowLeft', shiftKey: true });
    expect(onViewChange).toHaveBeenLastCalledWith({ startSec: 10, spanSec: 10 });
  });
});
