// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { planSeamPreview, buildSeamArgs } from './seamPreview';

describe('planSeamPreview', () => {
  it('十分長い区間は前後とも 1 秒', () => {
    expect(planSeamPreview(5000, 20000, 60000)).toEqual({
      tailStartSec: 19,
      headStartSec: 5,
      lengthSec: 1
    });
  });
  it('区間が 1 秒より短ければ B−A に縮める', () => {
    expect(planSeamPreview(100, 600, 60000)).toEqual({
      tailStartSec: 0.1,
      headStartSec: 0.1,
      lengthSec: 0.5
    });
  });
  it('A が 1 秒未満でも前半は A より前へはみ出さない', () => {
    const p = planSeamPreview(300, 800, null);
    expect(p?.tailStartSec).toBe(0.3);
    expect(p?.lengthSec).toBe(0.5);
  });
  it('不正な値は null', () => {
    expect(planSeamPreview(1000, 1000, null)).toBeNull();
    expect(planSeamPreview(2000, 1000, null)).toBeNull();
    expect(planSeamPreview(-1, 1000, null)).toBeNull();
    expect(planSeamPreview(1.5, 1000, null)).toBeNull();
    expect(planSeamPreview(0, 70000, 60000)).toBeNull();
  });
});

describe('buildSeamArgs', () => {
  it('同じ入力を 2 回開き、copy を使わず pcm_s16le 48kHz ステレオで出す', () => {
    const plan = planSeamPreview(5000, 20000, null)!;
    const args = buildSeamArgs('/x/v.mp4', plan, 1, '/tmp/o.wav');
    expect(args.filter((a) => a === '-i')).toHaveLength(2);
    expect(args).toContain('[0:a:1][1:a:1]concat=n=2:v=0:a=1[out]');
    expect(args).not.toContain('copy');
    expect(args).toContain('pcm_s16le');
    expect(args[args.indexOf('-ar') + 1]).toBe('48000');
    expect(args[args.indexOf('-ac') + 1]).toBe('2');
    expect(args[args.indexOf('-ss') + 1]).toBe('19.000');
    expect(args[args.lastIndexOf('-ss') + 1]).toBe('5.000');
  });
});
