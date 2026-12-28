/**
 * タグ / クリエイター等のアイコン画像として送ってよいファイルの検査（フロント側の足切り）。
 * サーバ `server/helpers/entityIcon.ts` の `IconFormat`（svg / png / webp / jpeg / gif）と揃える。
 * SVG はサーバがサニタイズして受け付ける（バナー画像 `bannerImage.ts` は SVG 不可なので別物）。
 * 中身の検証はサーバが行う。
 */

/** 受け付ける画像の MIME */
export const ICON_ACCEPT_TYPES: readonly string[] = [
  'image/svg+xml',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif'
];

/** `<input type="file" accept>` へそのまま渡せるカンマ区切り */
export const ICON_ACCEPT_ATTR = ICON_ACCEPT_TYPES.join(',');

/** 上限 50MB（サーバの `express.raw` の上限と同値） */
export const ICON_MAX_BYTES = 50 * 1024 * 1024;

/** MIME が空のブラウザ向けの拡張子表（小文字・ドットなし） */
const ICON_EXTENSIONS: readonly string[] = ['svg', 'png', 'webp', 'jpg', 'jpeg', 'gif'];

const FORMATS_HINT = 'svg / png / webp / jpeg / gif';

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

/** 送ってよければ null、NG なら表示用の日本語文言。MIME が空のときだけ拡張子で判定する */
export function validateIconFile(file: {
  type: string;
  name: string;
  size: number;
}): string | null {
  const mime = file.type.toLowerCase();
  const supported =
    mime !== ''
      ? ICON_ACCEPT_TYPES.includes(mime)
      : ICON_EXTENSIONS.includes(extensionOf(file.name));
  if (!supported) return `対応していない画像形式です（${FORMATS_HINT}）`;
  if (file.size > ICON_MAX_BYTES) {
    return `ファイルが大きすぎます（上限 ${ICON_MAX_BYTES / (1024 * 1024)}MB）`;
  }
  return null;
}
