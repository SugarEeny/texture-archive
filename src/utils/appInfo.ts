/** AGPL 13 条の「ソースの提供」を兼ねる。改変したものを公開するときは、そのソースの場所へ書き換える */
export const APP_SOURCE_URL = 'https://github.com/SugarEeny/texture-archive';
export const APP_LICENSE = 'AGPL-3.0-only';
export const APP_COPYRIGHT = 'Copyright (C) 2026 Eeny';

/** 例: `v0.1.0 · 6a2bbf91`。タグの無いビルドは「開発版」 */
export function formatAppVersion(): string {
  const { VITE_APP_VERSION, VITE_APP_COMMIT } = import.meta.env;
  return [VITE_APP_VERSION || '開発版', VITE_APP_COMMIT].filter(Boolean).join(' · ');
}
