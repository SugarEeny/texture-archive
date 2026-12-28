/**
 * 作品画像の上に乗せる小さなチップ（ページ番号・巻数・時刻）。
 *
 * **テーマトークンを使わない**（docs/design_system.md §1.5）。明るい絵にも暗い絵にも載るので、
 * 追従させるとどちらかで必ず消える。`ThumbnailBadges` の chip と同じ形だが、
 * あちらは種別 ID 用に uppercase を持つので共有しない。
 */
export const ON_ART_CHIP =
  'rounded-sm bg-on-art-scrim px-1.5 py-0.5 text-[11px] font-bold leading-none text-on-art-fg';
