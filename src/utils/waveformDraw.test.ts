import { describe, expect, it, vi } from 'vitest';
import { drawWaveform, type WaveformColors, type WaveformCtx } from './waveformDraw';

const colors: WaveformColors = { background: 'bg', wave: 'wave', accent: 'acc' };

function fakeCtx() {
  const fills: { style: unknown; alpha: number; rect: number[] }[] = [];
  const ctx = {
    fillStyle: '' as unknown,
    globalAlpha: 1,
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn((...rect: number[]) => {
      fills.push({ style: ctx.fillStyle, alpha: ctx.globalAlpha, rect });
    })
  };
  return { ctx: ctx as unknown as WaveformCtx & typeof ctx, fills };
}

describe('drawWaveform', () => {
  it('DPR を setTransform に渡し、地を塗る', () => {
    const { ctx, fills } = fakeCtx();
    drawWaveform(ctx, { width: 4, height: 10, dpr: 2, columns: new Float32Array(8), colors });
    expect(ctx.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);
    expect(fills[0]).toMatchObject({ style: 'bg', rect: [0, 0, 4, 10] });
  });

  it('区間内の列は accent、区間外は wave で描く', () => {
    const { ctx, fills } = fakeCtx();
    const columns = new Float32Array([-1, 1, -1, 1, -1, 1, -1, 1]);
    drawWaveform(ctx, {
      width: 4,
      height: 10,
      dpr: 1,
      columns,
      colors,
      rangeX: { x0: 1, x1: 3 }
    });
    const bars = fills.filter((f) => f.rect[3] === 10 && f.rect[2] === 1 && f.alpha === 1);
    expect(bars.map((b) => b.style)).toEqual(['wave', 'acc', 'acc', 'wave']);
  });

  it('区間の背景は accent を薄く敷く', () => {
    const { ctx, fills } = fakeCtx();
    drawWaveform(ctx, {
      width: 10,
      height: 10,
      dpr: 1,
      columns: new Float32Array(0),
      colors,
      rangeX: { x0: 2, x1: 5 }
    });
    const fill = fills.find((f) => f.style === 'acc');
    expect(fill?.rect).toEqual([2, 0, 3, 10]);
    expect(fill!.alpha).toBeLessThan(0.5);
  });

  it('無音の列も 1px の線として描き、画面外のマーカーは描かない', () => {
    const { ctx, fills } = fakeCtx();
    drawWaveform(ctx, {
      width: 2,
      height: 10,
      dpr: 1,
      columns: new Float32Array(4),
      colors,
      markerXs: [-5, 1]
    });
    const silent = fills.filter((f) => f.style === 'wave');
    expect(silent[0].rect[3]).toBe(1);
    const markers = fills.filter((f) => f.style === 'acc');
    expect(markers).toHaveLength(1);
    expect(markers[0].rect).toEqual([1, 0, 1, 10]);
  });
});
