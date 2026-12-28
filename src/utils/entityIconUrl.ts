/** アイコンを持つエンティティの種別（サーバの `/api/media/<種別>/:id/icon` のパス部分と同じ綴り） */
export type EntityIconKind = 'publishers' | 'creators' | 'platforms' | 'tags';

/**
 * パブリッシャー / クリエイター / プラットフォーム / タグのアイコン画像の URL。アイコンが無ければ null。
 *
 * **アイコン URL の組み立てはこの関数だけで行うこと。** `iconPath` のファイル名部分
 * （`icon-<hash12>.<ext>`。従来データの固定名 `icon.<ext>` もそのまま）を `?v=` に載せているため、
 * 画像を差し替えると URL が変わり、ブラウザが古い画像のキャッシュを掴み続けない。
 * 各所で URL を手組みするとこの版管理が壊れる（`subscriptionPlanBannerUrl` と同じ方式）。
 * サーバは `?v=` を無視するので、値そのものに意味は無い（URL を変えるためだけの印）。
 */
export function entityIconUrl(
  kind: EntityIconKind,
  id: number,
  iconPath: string | null | undefined
): string | null {
  if (!iconPath) return null;
  const fileName = iconPath.slice(iconPath.lastIndexOf('/') + 1);
  return `/api/media/${kind}/${id}/icon?v=${encodeURIComponent(fileName)}`;
}
