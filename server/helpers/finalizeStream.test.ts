// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { writeFinalizeEvent, makeHashProgress } from './finalizeStream';
import type { FinalizeEvent } from './finalizeStream';

function makeFakeRes() {
  const chunks: string[] = [];
  return {
    write: vi.fn((chunk: string) => {
      chunks.push(chunk);
      return true;
    }),
    get lines() {
      return chunks.flatMap((c) => c.split('\n').filter(Boolean));
    },
    get events() {
      return this.lines.map((l) => JSON.parse(l) as FinalizeEvent);
    }
  };
}

describe('writeFinalizeEvent', () => {
  it('改行付きの JSON 1 行を書き込む', () => {
    const res = makeFakeRes();
    const event: FinalizeEvent = {
      type: 'progress',
      step: 'saving',
      slotOrdinal: 1,
      slotCount: 1
    };
    writeFinalizeEvent(res as never, event);
    expect(res.write).toHaveBeenCalledOnce();
    const raw = res.write.mock.calls[0][0] as string;
    expect(raw.endsWith('\n')).toBe(true);
    expect(JSON.parse(raw.trim())).toEqual(event);
  });

  it('result イベントを正しくシリアライズする', () => {
    const res = makeFakeRes();
    const event: FinalizeEvent = {
      type: 'result',
      success: true,
      path: '/data/contents/1',
      variantIds: [{ slotIndex: 1, id: 42 }]
    };
    writeFinalizeEvent(res as never, event);
    expect(res.events[0]).toEqual(event);
  });
});

describe('makeHashProgress', () => {
  it('done===total のとき必ず emit する', () => {
    const emitted: Array<{ done: number; total: number }> = [];
    const emit = (done: number, total: number) => emitted.push({ done, total });
    const progress = makeHashProgress(emit, 5, 1, 1);
    // 全件処理
    for (let i = 1; i <= 5; i++) progress(i);
    expect(emitted.some((e) => e.done === 5 && e.total === 5)).toBe(true);
  });

  it('total が 0 のとき emit しない', () => {
    const emit = vi.fn();
    const progress = makeHashProgress(emit, 0, 1, 1);
    progress(0);
    expect(emit).not.toHaveBeenCalled();
  });

  it('total が大きいとき中間は間引きされ emit 回数が total 未満になる', () => {
    const emitted: number[] = [];
    const total = 200;
    const emit = (done: number) => emitted.push(done);
    const progress = makeHashProgress(emit, total, 1, 1);
    for (let i = 1; i <= total; i++) progress(i);
    // 200 枚全件 emit はしない（スロットリングされている）
    expect(emitted.length).toBeLessThan(total);
    // 最終件は必ず emit
    expect(emitted[emitted.length - 1]).toBe(total);
  });

  it('total が小さい (<=5) とき全件 emit する', () => {
    const emitted: number[] = [];
    const total = 3;
    const emit = (done: number) => emitted.push(done);
    const progress = makeHashProgress(emit, total, 1, 1);
    for (let i = 1; i <= total; i++) progress(i);
    expect(emitted).toEqual([1, 2, 3]);
  });

  it('slotCount > 1 のとき emit コールバックに slotOrdinal/slotCount が渡る', () => {
    const emitted: Array<{ done: number; total: number; slotOrdinal: number; slotCount: number }> =
      [];
    const emit = (done: number, total: number, slotOrdinal: number, slotCount: number) =>
      emitted.push({ done, total, slotOrdinal, slotCount });
    const progress = makeHashProgress(emit, 2, 2, 3);
    progress(1);
    progress(2);
    expect(emitted.every((e) => e.slotOrdinal === 2 && e.slotCount === 3)).toBe(true);
  });
});
