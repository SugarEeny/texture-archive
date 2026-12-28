// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { framePositions } from './framePositions';

describe('framePositions', () => {
  it('尺の 5%〜95% を等間隔に取る', () => {
    const p = framePositions(100_000, 16);
    expect(p).toHaveLength(16);
    expect(p[0]).toBe(5_000);
    expect(p[15]).toBe(95_000);
    // 等間隔（0.9 / 15 = 6%）
    expect(p[1] - p[0]).toBe(6_000);
  });

  it('先頭と末尾を避ける（黒画面・ロゴ・エンドカードを踏まない）', () => {
    const p = framePositions(100_000, 16);
    expect(Math.min(...p)).toBeGreaterThan(0);
    expect(Math.max(...p)).toBeLessThan(100_000);
  });

  it('必ず尺の内側に収まる', () => {
    // 尺を超える位置に -ss を当てると ffmpeg は exit code 0 のまま 0 バイトを返す。
    // 静かに失敗するので、位置の側で必ず抑える
    for (const dur of [1, 10, 999, 1000, 19_583, 3_600_000]) {
      for (const pos of framePositions(dur, 16)) {
        expect(pos).toBeGreaterThanOrEqual(0);
        expect(pos).toBeLessThan(dur);
      }
    }
  });

  it('短い動画では点が重複しないよう間引く', () => {
    const p = framePositions(10, 16);
    expect(new Set(p).size).toBe(p.length);
    expect(p.length).toBeLessThanOrEqual(16);
  });

  it('尺が 0 以下なら取らない', () => {
    expect(framePositions(0, 16)).toEqual([]);
    expect(framePositions(-1, 16)).toEqual([]);
  });

  it('1 点だけ求められたら中央を取る', () => {
    expect(framePositions(100_000, 1)).toEqual([50_000]);
  });

  it('0 点以下を求められたら空', () => {
    expect(framePositions(100_000, 0)).toEqual([]);
  });

  it('昇順で返す', () => {
    const p = framePositions(600_000, 16);
    expect([...p].sort((a, b) => a - b)).toEqual(p);
  });
});
