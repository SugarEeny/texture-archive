// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { releaseDateLabelOf, NEUTRAL_RELEASE_DATE_LABEL } from './releaseDateLabel';

describe('releaseDateLabelOf', () => {
  it('プラットフォームの種別ごとの呼び名を返す', () => {
    expect(releaseDateLabelOf('purchase')).toBe('発売日');
    expect(releaseDateLabelOf('subscription')).toBe('公開日');
    expect(releaseDateLabelOf('social_media')).toBe('投稿日');
  });

  // Platform.type は自由な String 列で、ContentDetail.platformType には 'other' もある。
  // 描画中に呼ばれるので、知らない値で落とさず中立語へ倒す
  it('種別が無い・知らない値なら中立語', () => {
    expect(NEUTRAL_RELEASE_DATE_LABEL).toBe('リリース日');
    expect(releaseDateLabelOf(null)).toBe('リリース日');
    expect(releaseDateLabelOf(undefined)).toBe('リリース日');
    expect(releaseDateLabelOf('other')).toBe('リリース日');
    expect(releaseDateLabelOf('toString')).toBe('リリース日');
  });
});
