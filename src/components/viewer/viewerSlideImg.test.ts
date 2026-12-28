import { describe, it, expect } from 'vitest';
import { getImgStyle, getImgClass } from './viewerSlideImg';

const sizes = new Map([
  [1, { width: 400, height: 600 }],
  [2, { width: 300, height: 600 }]
]);

describe('getImgStyle', () => {
  it('原寸 × scale の寸法を明示する（クラス任せにすると引き伸ばせない）', () => {
    expect(getImgStyle(1, sizes, 0.5)).toEqual({ width: 200, height: 300 });
  });

  it('1 を超える倍率でも同じ式で決まる', () => {
    expect(getImgStyle(1, sizes, 3)).toEqual({ width: 1200, height: 1800 });
  });

  it('ページごとに原寸が違えば寸法も違う', () => {
    expect(getImgStyle(2, sizes, 2)).toEqual({ width: 600, height: 1200 });
  });

  it('小数の寸法は丸める', () => {
    expect(getImgStyle(1, sizes, 0.333)).toEqual({ width: 133, height: 200 });
  });

  it('原寸が未取得のページは寸法を出さない（クラス側の収まりに委ねる）', () => {
    expect(getImgStyle(99, sizes, 0.5)).toEqual({});
  });
});

describe('getImgClass', () => {
  it('fit: 寸法未確定フレームの保険としてコンテナに収める', () => {
    expect(getImgClass('fit')).toBe('max-h-full max-w-full object-contain');
  });

  it('fit-width: 高さは制限しない（縦に溢れてスクロールするのが正しい）', () => {
    // max-h-full を残すと style の height が clamp され、object-contain で幅まで縮む
    expect(getImgClass('fit-width')).toBe('max-w-full object-contain');
  });

  it('dot / custom: 寸法指定を潰さない', () => {
    expect(getImgClass('dot')).toBe('max-w-none max-h-none');
    expect(getImgClass('custom')).toBe('max-w-none max-h-none');
  });
});
