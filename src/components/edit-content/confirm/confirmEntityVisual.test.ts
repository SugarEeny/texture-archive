import { describe, it, expect } from 'vitest';
import { resolveConfirmEntityVisual, type ConfirmEntitySources } from './confirmEntityVisual';

const item = (id: number, name: string, extra: object = {}) => ({
  id,
  name,
  distinguishingText: null,
  iconPath: null,
  imageUrl: null,
  totalCount: 0,
  countsByContentType: {},
  aliases: [],
  ...extra
});

const sources: ConfirmEntitySources = {
  publishers: [item(1, '蒼月出版', { iconPath: 'x/icon-abc.webp' }), item(2, '無印')],
  creators: [
    item(10, '同名', { iconPath: 'c/icon-1.webp' }),
    item(11, '同名', { iconPath: 'c/icon-2.webp' })
  ],
  series: [item(5, '夏色', { imageUrl: '/thumb/5.webp' })],
  platforms: [{ id: '3', name: 'DLsite', iconPath: 'p/icon-d.png' }]
};

describe('resolveConfirmEntityVisual', () => {
  it('出版社は id から iconPath の URL を作る', () => {
    expect(
      resolveConfirmEntityVisual({ kind: 'publishers', id: 1, name: '蒼月出版' }, sources)
    ).toEqual({ imageUrl: '/api/media/publishers/1/icon?v=icon-abc.webp', initial: '蒼' });
  });

  it('出版社は id が無ければ名前で引く', () => {
    expect(
      resolveConfirmEntityVisual({ kind: 'publishers', id: null, name: '蒼月出版' }, sources)
        .imageUrl
    ).toBe('/api/media/publishers/1/icon?v=icon-abc.webp');
  });

  it('クリエイターは id で引き、同名別人を取り違えない', () => {
    const v = resolveConfirmEntityVisual({ kind: 'creators', id: 11, name: '同名' }, sources);
    expect(v.imageUrl).toBe('/api/media/creators/11/icon?v=icon-2.webp');
  });

  it('id が null のクリエイターは頭文字', () => {
    expect(
      resolveConfirmEntityVisual({ kind: 'creators', id: null, name: '同名' }, sources)
    ).toEqual({ imageUrl: null, initial: '同' });
  });

  it('シリーズは名前から代表サムネを引く', () => {
    expect(
      resolveConfirmEntityVisual({ kind: 'series', id: null, name: '夏色' }, sources).imageUrl
    ).toBe('/thumb/5.webp');
  });

  it('プラットフォームは名前から iconPath を引く', () => {
    expect(
      resolveConfirmEntityVisual({ kind: 'platforms', id: null, name: 'DLsite' }, sources).imageUrl
    ).toBe('/api/media/platforms/3/icon?v=icon-d.png');
  });

  it('当たらなければ頭文字だけ', () => {
    expect(
      resolveConfirmEntityVisual({ kind: 'platforms', id: null, name: 'BOOTH' }, sources)
    ).toEqual({ imageUrl: null, initial: 'B' });
    expect(
      resolveConfirmEntityVisual({ kind: 'publishers', id: 2, name: '無印' }, sources)
    ).toEqual({ imageUrl: null, initial: '無' });
  });
});
