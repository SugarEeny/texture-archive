import { describe, it, expect } from 'vitest';
import {
  DEFAULT_VIEWER_IMAGE_COMMON,
  computePhysicalScale,
  resolveImageRendering,
  resolveInterpolation,
  type InterpolationTag
} from './imageInterpolation';
import type { ViewerImageCommonSettings } from '../../types/viewer';

const tag = (id: number, name: string): InterpolationTag => ({ id, name });

const imageCommon = (
  partial: Partial<ViewerImageCommonSettings> = {}
): ViewerImageCommonSettings => ({ ...DEFAULT_VIEWER_IMAGE_COMMON, ...partial });

describe('computePhysicalScale', () => {
  it('描画CSS幅 / 配信画素幅 × dpr を返す', () => {
    // 2048px の画像を 2048 CSS px で描き、dpr=2 → 物理的には 4096px に引き伸ばされている
    expect(computePhysicalScale(2048, 2048, 2)).toBe(2);
  });

  it('配信画素より小さく描いていれば 1 未満になる', () => {
    // 2048px の画像を 512 CSS px で描き、dpr=2 → 物理 1024px なので縮小
    expect(computePhysicalScale(512, 2048, 2)).toBe(0.5);
  });

  it('dpr=2 の等倍表示（CSS幅 = 配信画素の半分）はちょうど 1 になる', () => {
    expect(computePhysicalScale(1024, 2048, 2)).toBe(1);
  });

  // 画像のデコード前や、レイアウト前の計測では 0 が返る。
  // 0 を返して呼び出し側で auto に倒す（未確定を「縮小」と誤って扱わない）
  it('配信画素幅が未確定（0）なら 0 を返す', () => {
    expect(computePhysicalScale(1024, 0, 2)).toBe(0);
  });

  it('描画幅が未確定（0）なら 0 を返す', () => {
    expect(computePhysicalScale(0, 2048, 2)).toBe(0);
  });
});

describe('resolveImageRendering', () => {
  it('滑らか（auto）を選んでいれば倍率によらず auto', () => {
    expect(resolveImageRendering('auto', 4)).toBe('auto');
    expect(resolveImageRendering('auto', 0.5)).toBe('auto');
  });

  it('補間なしでも等倍以下なら auto（縮小時のジャギーを避ける）', () => {
    expect(resolveImageRendering('pixelated', 1)).toBe('auto');
    expect(resolveImageRendering('pixelated', 0.5)).toBe('auto');
  });

  // dot（等倍）モードは modeScale=1/dpr だが、getImgStyle の Math.round で
  // 物理倍率が 1.0017 のように 1 をわずかに超える。ここで pixelated になると
  // 「等倍なのにドットが立つ」ので許容幅で吸収する
  it('補間なしでも丸め誤差程度の超過（1.0017）は auto', () => {
    expect(resolveImageRendering('pixelated', 1.0017)).toBe('auto');
  });

  it('補間なしで許容幅を超えて拡大していれば pixelated', () => {
    expect(resolveImageRendering('pixelated', 1.006)).toBe('pixelated');
    // Retina の CSS 等倍表示は物理的には 2 倍拡大なので効かせる
    expect(resolveImageRendering('pixelated', 2)).toBe('pixelated');
  });

  it('倍率が未確定（0）なら auto にフォールバックする', () => {
    expect(resolveImageRendering('pixelated', 0)).toBe('auto');
  });
});

describe('resolveInterpolation', () => {
  it('ルールが空なら既定値をそのまま使う', () => {
    const r = resolveInterpolation(imageCommon({ interpolation: 'pixelated' }), [tag(1, 'マンガ')]);
    expect(r.mode).toBe('pixelated');
    expect(r.rule).toBeNull();
    expect(r.tag).toBeNull();
  });

  it('作品のタグに一致するルールがあればそのルールを使う', () => {
    const rule = { tagId: 7, tagTitle: 'ピクセルアート', interpolation: 'pixelated' as const };
    const r = resolveInterpolation(imageCommon({ interpolationRules: [rule] }), [
      tag(3, '同人'),
      tag(7, 'ピクセルアート')
    ]);
    expect(r.mode).toBe('pixelated');
    expect(r.rule).toEqual(rule);
    expect(r.tag).toEqual(tag(7, 'ピクセルアート'));
  });

  it('複数一致したら配列の先頭に近いルールが勝つ', () => {
    const first = { tagId: 7, tagTitle: 'ピクセルアート', interpolation: 'pixelated' as const };
    const second = { tagId: 3, tagTitle: '高解像度', interpolation: 'auto' as const };
    const r = resolveInterpolation(imageCommon({ interpolationRules: [first, second] }), [
      tag(3, '高解像度'),
      tag(7, 'ピクセルアート')
    ]);
    expect(r.rule).toEqual(first);
    expect(r.mode).toBe('pixelated');
  });

  it('優先順位はルールの並び順で決まり、作品側のタグの並びには依存しない', () => {
    const first = { tagId: 7, tagTitle: 'ピクセルアート', interpolation: 'pixelated' as const };
    const second = { tagId: 3, tagTitle: '高解像度', interpolation: 'auto' as const };
    const rules = imageCommon({ interpolationRules: [first, second] });
    const a = resolveInterpolation(rules, [tag(3, '高解像度'), tag(7, 'ピクセルアート')]);
    const b = resolveInterpolation(rules, [tag(7, 'ピクセルアート'), tag(3, '高解像度')]);
    expect(a.rule).toEqual(b.rule);
  });

  it('ルールを並べ替えると勝つルールが変わる', () => {
    const pixel = { tagId: 7, tagTitle: 'ピクセルアート', interpolation: 'pixelated' as const };
    const smooth = { tagId: 3, tagTitle: '高解像度', interpolation: 'auto' as const };
    const tags = [tag(3, '高解像度'), tag(7, 'ピクセルアート')];
    expect(
      resolveInterpolation(imageCommon({ interpolationRules: [smooth, pixel] }), tags).mode
    ).toBe('auto');
  });

  it('どのルールにも一致しなければ既定値を使う', () => {
    const rule = { tagId: 7, tagTitle: 'ピクセルアート', interpolation: 'pixelated' as const };
    const r = resolveInterpolation(
      imageCommon({ interpolation: 'auto', interpolationRules: [rule] }),
      [tag(1, 'マンガ')]
    );
    expect(r.mode).toBe('auto');
    expect(r.rule).toBeNull();
  });

  // 統合・削除で消えたタグを指すルールは、作品側に一致するタグが無いので単に発動しない
  it('削除済みタグを指すルールは発動せず、後続のルールが評価される', () => {
    const dead = { tagId: 999, tagTitle: '消えたタグ', interpolation: 'auto' as const };
    const alive = { tagId: 7, tagTitle: 'ピクセルアート', interpolation: 'pixelated' as const };
    const r = resolveInterpolation(imageCommon({ interpolationRules: [dead, alive] }), [
      tag(7, 'ピクセルアート')
    ]);
    expect(r.rule).toEqual(alive);
    expect(r.mode).toBe('pixelated');
  });

  it('作品にタグが1つも無ければ既定値を使う', () => {
    const rule = { tagId: 7, tagTitle: 'ピクセルアート', interpolation: 'pixelated' as const };
    const r = resolveInterpolation(imageCommon({ interpolationRules: [rule] }), []);
    expect(r.mode).toBe('auto');
    expect(r.rule).toBeNull();
  });
});
