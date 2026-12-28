import { describe, it, expect } from 'vitest';
import { timeToFrame, frameToTime, frameStepSeconds } from './videoFrame';

describe('timeToFrame', () => {
  it('秒×fps を切り捨てしてフレーム番号(0始まり)にする', () => {
    expect(timeToFrame(0, 30)).toBe(0);
    expect(timeToFrame(1, 30)).toBe(30);
    expect(timeToFrame(2.0167, 29.97)).toBe(60);
  });
  it('fps が 0/未定義なら 0', () => {
    expect(timeToFrame(5, 0)).toBe(0);
    expect(timeToFrame(5, null)).toBe(0);
  });
});

describe('frameToTime', () => {
  it('フレーム番号 → 秒（中央寄せで丸め誤差を避ける）', () => {
    expect(frameToTime(0, 30)).toBeCloseTo(0.0167, 3);
    expect(frameToTime(30, 30)).toBeCloseTo(1.0167, 3);
  });
  it('fps が無効なら 0', () => {
    expect(frameToTime(10, 0)).toBe(0);
    expect(frameToTime(10, null)).toBe(0);
  });
});

describe('frameStepSeconds', () => {
  it('1 フレーム分の秒数を返す', () => {
    expect(frameStepSeconds(30)).toBeCloseTo(1 / 30, 6);
  });
  it('fps が無効なら 0', () => {
    expect(frameStepSeconds(null)).toBe(0);
  });
});

describe('timeToFrame / frameToTime 往復恒等性', () => {
  it('timeToFrame(frameToTime(k)) === k（fps=30）', () => {
    const fps = 30;
    for (let k = 0; k <= 10; k++) {
      expect(timeToFrame(frameToTime(k, fps), fps)).toBe(k);
    }
  });
  it('timeToFrame(frameToTime(k)) === k（fps=29.97）', () => {
    const fps = 29.97;
    for (let k = 0; k <= 10; k++) {
      expect(timeToFrame(frameToTime(k, fps), fps)).toBe(k);
    }
  });
});

describe('コマ送りシミュレーション', () => {
  const fps = 30;
  const step = (t: number, dir: number) => frameToTime(timeToFrame(t, fps) + dir, fps);

  it('進む方向(+1): 連続適用でフレーム番号が毎回+1される', () => {
    let t = frameToTime(0, fps); // フレーム0の中央
    for (let expected = 1; expected <= 10; expected++) {
      t = step(t, +1);
      expect(timeToFrame(t, fps)).toBe(expected);
    }
  });

  it('戻る方向(-1): 連続適用でフレーム番号が毎回-1される（止まらない）', () => {
    let t = frameToTime(10, fps); // フレーム10の中央
    for (let expected = 9; expected >= 0; expected--) {
      t = step(t, -1);
      expect(timeToFrame(t, fps)).toBe(expected);
    }
  });
});
