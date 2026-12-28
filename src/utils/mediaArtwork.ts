/**
 * MediaSession（OS のロック画面 / 通知領域 / コントロールセンター）へ渡すアートワーク配列を
 * 作品サムネイル URL から組み立てる。
 *
 * 注意: 配信 URL `/api/media/:id/thumbnail` は拡張子を持たないため、`type` を省略すると
 *       ブラウザが MIME を推測できず候補ごと捨てる（アートワークが表示されなかった原因）。
 *       `sizes` も同じく選択スコアの材料になるため必ず添える。
 *       旧バージョンが残した `thumbnail.jpg` / `.png` の作品では `image/webp` 宣言が実体と
 *       ずれるので、宣言なしの候補を同じ src で 2 件目に積んで取りこぼしを防ぐ。
 */

/** サムネイル生成の出力サイズ（server/helpers/thumbnail.ts: 512 inside / WebP 固定） */
const THUMBNAIL_SIZES = '512x512';

export function buildMediaArtwork(url: string | null | undefined): MediaImage[] {
  if (!url) return [];
  const src = new URL(url, window.location.origin).href;
  return [
    { src, sizes: THUMBNAIL_SIZES, type: 'image/webp' },
    { src, sizes: THUMBNAIL_SIZES }
  ];
}
