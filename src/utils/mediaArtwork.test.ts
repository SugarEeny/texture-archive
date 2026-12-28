import { describe, it, expect } from 'vitest';
import { buildMediaArtwork } from './mediaArtwork';

describe('buildMediaArtwork', () => {
  it('サムネイルが無ければ空配列を返す', () => {
    expect(buildMediaArtwork(null)).toEqual([]);
  });

  // ブラウザ/OS 側は別コンテキストでこの URL を取得するため、
  // ルート相対のままだと解決に失敗し得る
  it('ルート相対のサムネイル URL を絶対 URL に変換する', () => {
    const [first] = buildMediaArtwork('/api/media/7/thumbnail');
    expect(first.src).toMatch(/^https?:\/\//);
    expect(first.src.endsWith('/api/media/7/thumbnail')).toBe(true);
  });

  // 配信 URL には拡張子が無く、type 省略時はブラウザが MIME を推測できずに
  // 候補ごと捨ててしまう（アートワークが出なかった原因）
  it('サイズと MIME タイプを明示した候補を返す', () => {
    const [first] = buildMediaArtwork('/api/media/7/thumbnail');
    expect(first.sizes).toBe('512x512');
    expect(first.type).toBe('image/webp');
  });

  // 旧バージョンが生成した thumbnail.jpg / .png が残っている作品では
  // type 宣言と実体がずれるため、宣言なしの候補も同じ src で添える
  it('MIME タイプを宣言しない候補も同じ src で添える', () => {
    const artwork = buildMediaArtwork('/api/media/7/thumbnail');
    expect(artwork).toHaveLength(2);
    expect(artwork[1].type).toBeUndefined();
    expect(artwork[1].src).toBe(artwork[0].src);
  });
});
