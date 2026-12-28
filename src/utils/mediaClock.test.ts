import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  readMediaTime,
  resetMediaClockForTest,
  seekMediaTime,
  setMediaClock,
  type MediaClock
} from './mediaClock';

const makeEl = (currentTime = 0) => ({ currentTime }) as HTMLMediaElement;

describe('mediaClock', () => {
  beforeEach(() => resetMediaClockForTest());

  it('登録が無ければ currentTime をそのまま読み書きする', () => {
    const el = makeEl(3);
    expect(readMediaTime(el)).toBe(3);
    seekMediaTime(el, 7);
    expect(el.currentTime).toBe(7);
  });

  it('登録すると clock の換算を通る（要素の currentTime には直接触れない）', () => {
    const el = makeEl(100);
    const seek = vi.fn();
    const clock: MediaClock = { read: () => 12.5, seek };
    setMediaClock(el, clock);
    expect(readMediaTime(el)).toBe(12.5);
    seekMediaTime(el, 9);
    expect(seek).toHaveBeenCalledWith(el, 9);
    expect(el.currentTime).toBe(100);
  });

  it('要素ごとに独立している', () => {
    const a = makeEl(1);
    const b = makeEl(2);
    setMediaClock(a, { read: () => 50, seek: vi.fn() });
    expect(readMediaTime(a)).toBe(50);
    expect(readMediaTime(b)).toBe(2);
  });

  it('null で解除すると素通しに戻る', () => {
    const el = makeEl(4);
    setMediaClock(el, { read: () => 99, seek: vi.fn() });
    setMediaClock(el, null);
    expect(readMediaTime(el)).toBe(4);
  });

  it('resetMediaClockForTest で全登録が消える', () => {
    const el = makeEl(4);
    setMediaClock(el, { read: () => 99, seek: vi.fn() });
    resetMediaClockForTest();
    expect(readMediaTime(el)).toBe(4);
  });
});
