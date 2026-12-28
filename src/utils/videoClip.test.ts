import { describe, it, expect } from 'vitest';
import {
  segmentMatchesRange,
  isClipEligible,
  CLIP_ELIGIBLE_MIN_SPAN_MS,
  CLIP_ELIGIBLE_MAX_SPAN_MS
} from './videoClip';

describe('segmentMatchesRange', () => {
  const clip = { startMs: 7000, endMs: 15000 };

  it('A/B がクリップの両端と一致すれば true', () => {
    expect(segmentMatchesRange(clip, 7000, 15000, 30)).toBe(true);
  });

  it('1 コマ以内のずれは許容する（コマ境界への丸め分。30fps = 33.3ms）', () => {
    expect(segmentMatchesRange(clip, 7033, 14967, 30)).toBe(true);
  });

  it('1 コマを超えてずれたら false（開始・終了のどちらでも）', () => {
    expect(segmentMatchesRange(clip, 7040, 15000, 30)).toBe(false);
    expect(segmentMatchesRange(clip, 7000, 15040, 30)).toBe(false);
  });

  it('fps が低いほど許容は広がる（10fps = 100ms）', () => {
    expect(segmentMatchesRange(clip, 7090, 15000, 10)).toBe(true);
  });

  it('fps が無い（null / 0 以下）なら 1/30 秒相当で判断する', () => {
    expect(segmentMatchesRange(clip, 7033, 15000, null)).toBe(true);
    expect(segmentMatchesRange(clip, 7040, 15000, null)).toBe(false);
    expect(segmentMatchesRange(clip, 7040, 15000, 0)).toBe(false);
  });
});

describe('isClipEligible', () => {
  it('direct かつ区間長が範囲内なら適格', () => {
    expect(isClipEligible({ mode: 'direct', aMs: 1000, bMs: 3000 })).toBe(true);
  });

  it('hls は不適格', () => {
    expect(isClipEligible({ mode: 'hls', aMs: 1000, bMs: 3000 })).toBe(false);
  });

  it('descriptor 未取得(null)は不適格', () => {
    expect(isClipEligible({ mode: null, aMs: 1000, bMs: 3000 })).toBe(false);
  });

  it('下限未満（短すぎる）は不適格', () => {
    expect(
      isClipEligible({ mode: 'direct', aMs: 1000, bMs: 1000 + CLIP_ELIGIBLE_MIN_SPAN_MS - 1 })
    ).toBe(false);
  });

  it('下限ちょうどは適格', () => {
    expect(
      isClipEligible({ mode: 'direct', aMs: 1000, bMs: 1000 + CLIP_ELIGIBLE_MIN_SPAN_MS })
    ).toBe(true);
  });

  it('上限超（長すぎる）は不適格', () => {
    expect(isClipEligible({ mode: 'direct', aMs: 0, bMs: CLIP_ELIGIBLE_MAX_SPAN_MS + 1 })).toBe(
      false
    );
  });

  it('上限は 60 秒（サーバーの CLIP_MAX_SEC と同じ）', () => {
    expect(CLIP_ELIGIBLE_MAX_SPAN_MS).toBe(60_000);
    expect(CLIP_ELIGIBLE_MIN_SPAN_MS).toBe(500);
  });

  it('上限ちょうどは適格', () => {
    expect(isClipEligible({ mode: 'direct', aMs: 0, bMs: CLIP_ELIGIBLE_MAX_SPAN_MS })).toBe(true);
  });
});
