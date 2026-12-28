import { describe, expect, it } from 'vitest';
import {
  MIN_SPREAD_GUTTER,
  canUseSpread,
  spreadFlowViewport,
  spreadGutter
} from './spreadGeometry';

describe('canUseSpread', () => {
  it('大きな横長画面では true', () => {
    expect(canUseSpread({ width: 1400, height: 900 })).toBe(true);
  });

  it('幅が PC/SP 閾値未満なら false（文字サイズ固定のため半ページが破綻する）', () => {
    expect(canUseSpread({ width: 1023, height: 900 })).toBe(false);
    expect(canUseSpread({ width: 1024, height: 900 })).toBe(true);
  });

  it('縦長は false（iPad 縦 1024x1366 では半ページが細長くなる）', () => {
    expect(canUseSpread({ width: 1024, height: 1366 })).toBe(false);
  });

  it('正方形は false（横長を要求する）', () => {
    expect(canUseSpread({ width: 1200, height: 1200 })).toBe(false);
  });
});

describe('spreadGutter', () => {
  it('ノドは向かい合うページの余白 2×pageMargin', () => {
    expect(spreadGutter(24)).toBe(48);
    expect(spreadGutter(64)).toBe(128);
  });

  it('最小幅を下回らない（pageMargin=0 でも左右ページが密着しない）', () => {
    expect(spreadGutter(0)).toBe(MIN_SPREAD_GUTTER);
    expect(spreadGutter(10)).toBe(MIN_SPREAD_GUTTER);
  });
});

describe('spreadFlowViewport', () => {
  it('フロー2枚 + ノド が viewport 幅ちょうどに一致する（単ページ時の本文幅と揃う）', () => {
    const viewport = { width: 1400, height: 900 };
    const flow = spreadFlowViewport(viewport, 24);
    expect(flow.width * 2 + spreadGutter(24)).toBe(viewport.width);
  });

  it('高さは viewport のまま（フローは半幅・全高）', () => {
    expect(spreadFlowViewport({ width: 1400, height: 900 }, 24).height).toBe(900);
  });

  it('pageMargin=0 でも最小ノドぶんが引かれる', () => {
    expect(spreadFlowViewport({ width: 1000, height: 800 }, 0).width).toBe(
      (1000 - MIN_SPREAD_GUTTER) / 2
    );
  });

  it('ノドが viewport 幅を超えても負の幅を返さない', () => {
    expect(spreadFlowViewport({ width: 30, height: 800 }, 0).width).toBe(0);
  });
});
