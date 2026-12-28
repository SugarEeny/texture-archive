import { describe, it, expect } from 'vitest';
import { entityIconUrl } from './entityIconUrl';

describe('entityIconUrl', () => {
  it('iconPath が null / undefined / 空文字なら null', () => {
    expect(entityIconUrl('publishers', 1, null)).toBeNull();
    expect(entityIconUrl('creators', 1, undefined)).toBeNull();
    expect(entityIconUrl('platforms', 1, '')).toBeNull();
  });

  it('種別ごとに /api/media/<種別>/:id/icon の URL になり、?v= にファイル名（ハッシュ入り）を付ける', () => {
    expect(entityIconUrl('publishers', 5, 'publishers/5/icon-0123456789ab.webp')).toBe(
      '/api/media/publishers/5/icon?v=icon-0123456789ab.webp'
    );
    expect(entityIconUrl('creators', 12, 'creators/12/icon-0123456789ab.png')).toBe(
      '/api/media/creators/12/icon?v=icon-0123456789ab.png'
    );
    expect(entityIconUrl('platforms', 3, 'platforms/3/icon-0123456789ab.svg')).toBe(
      '/api/media/platforms/3/icon?v=icon-0123456789ab.svg'
    );
  });

  it('従来の固定名（icon.png）でもファイル名が鍵になる', () => {
    expect(entityIconUrl('platforms', 1, 'platforms/1/icon.png')).toBe(
      '/api/media/platforms/1/icon?v=icon.png'
    );
  });

  it('差し替えで iconPath が変われば URL も変わる（ブラウザのキャッシュを掴まない）', () => {
    const before = entityIconUrl('publishers', 5, 'publishers/5/icon-aaaaaaaaaaaa.png');
    const after = entityIconUrl('publishers', 5, 'publishers/5/icon-bbbbbbbbbbbb.webp');
    expect(before).not.toBe(after);
    // 固定名から ハッシュ入りへの移行でも変わる
    expect(entityIconUrl('publishers', 5, 'publishers/5/icon.png')).not.toBe(before);
  });

  it('同じ iconPath なら同じ URL（再描画で img の src が変わらない）', () => {
    expect(entityIconUrl('creators', 2, 'creators/2/icon-aaaaaaaaaaaa.png')).toBe(
      entityIconUrl('creators', 2, 'creators/2/icon-aaaaaaaaaaaa.png')
    );
  });

  it('ファイル名は encodeURIComponent する', () => {
    expect(entityIconUrl('creators', 1, 'creators/1/ic on&x.png')).toBe(
      `/api/media/creators/1/icon?v=${encodeURIComponent('ic on&x.png')}`
    );
  });

  it('区切り文字を含まない iconPath でもそのまま v に使う', () => {
    expect(entityIconUrl('platforms', 2, 'icon-x.png')).toBe(
      '/api/media/platforms/2/icon?v=icon-x.png'
    );
  });
});

describe('entityIconUrl（tags）', () => {
  it('タグは /api/media/tags/:id/icon の URL になる', () => {
    expect(entityIconUrl('tags', 7, 'tags/7/icon-0123456789ab.webp')).toBe(
      '/api/media/tags/7/icon?v=icon-0123456789ab.webp'
    );
  });
});
