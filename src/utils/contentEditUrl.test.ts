import { describe, it, expect } from 'vitest';
import { buildContentEditUrl } from './contentEditUrl';

describe('buildContentEditUrl', () => {
  it('形式ごとの編集ルートを作る', () => {
    expect(buildContentEditUrl(5, 'purchase')).toBe('/contents/5/edit/purchase');
    expect(buildContentEditUrl(5, 'social_media')).toBe('/contents/5/edit/social_media');
  });

  it('article を渡すと記事タブを開くクエリが付く', () => {
    expect(buildContentEditUrl(5, 'subscription', 'new')).toBe(
      '/contents/5/edit/subscription?article=new'
    );
    expect(buildContentEditUrl(5, 'purchase', 12)).toBe('/contents/5/edit/purchase?article=12');
  });
});
