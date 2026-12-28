/**
 * エンティティ（パブリッシャー / クリエイター / プラットフォーム）のアイコンを
 * 保存・配信するための共通ヘルパー。
 *
 * 既定は無加工（受け取ったバイト列をそのまま保存）。縮小・WebP 化は設定
 * （`data/settings.json` の imageImport.icon）で選ぶ。SVG は設定に関係なくサニタイズだけ行う。
 *
 * ファイル名は内容ハッシュ入り（`icon-<sha256 先頭12桁>.<ext>`）で、差し替えのたびに URL の鍵が変わる
 * （`entityBanner.ts` と同じ方式）。固定名だと `<img src>` が変わらず、ブラウザが古い画像を出し続ける。
 * 古いファイルはここでは消さない: 先に消すと DB 更新に失敗したとき参照先が消える。
 * 呼び出し側が「書く → DB 更新 → `removeEntityIcons`」の順で掃除する。
 * 従来の固定名（`icon.<ext>`）は DB の iconPath から解決して配信できるので、移行は要らず、差し替え時に掃除される。
 */

import path from 'path';
import fs from 'fs';
import { createHash } from 'crypto';
import { sanitizeSvg } from './entityIcon/svgSanitize';
import { transformRasterImage } from './entityIcon/transformRasterImage';
import { readAppSettings } from './appSettings';
import { HttpError } from './HttpError';
import { logger } from './logger';

export { sanitizeSvg };

/** 保存を受け付ける画像形式 */
export type IconFormat = 'svg' | 'png' | 'webp' | 'jpeg' | 'gif';

// SVG 判定のために先頭を覗く最大バイト数（DOCTYPE + コメントが続くケースを想定）
const SVG_SNIFF_BYTES = 4096;

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * 先頭のバイト列（マジックバイト）から画像形式を判定する。
 * SVG はテキストなので、BOM / 空白 / XML 宣言 / コメント / DOCTYPE を読み飛ばして `<svg` を探す。
 * @returns 判定できなければ null
 */
export function sniffImageFormat(buf: Buffer): IconFormat | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_MAGIC)) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length >= 6) {
    const head6 = buf.toString('latin1', 0, 6);
    if (head6 === 'GIF87a' || head6 === 'GIF89a') return 'gif';
  }
  // WebP は RIFF コンテナ: "RIFF" + サイズ4byte + "WEBP"
  if (
    buf.length >= 12 &&
    buf.toString('latin1', 0, 4) === 'RIFF' &&
    buf.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  return looksLikeSvg(buf) ? 'svg' : null;
}

/** 先頭のプロローグ（BOM / 空白 / XML 宣言 / コメント / DOCTYPE）を読み飛ばして `<svg` かを見る */
function looksLikeSvg(buf: Buffer): boolean {
  let head = buf.toString('utf8', 0, Math.min(buf.length, SVG_SNIFF_BYTES));
  if (head.charCodeAt(0) === 0xfeff) head = head.slice(1);

  let i = 0;
  for (;;) {
    while (i < head.length && /\s/.test(head[i] as string)) i++;
    if (head.startsWith('<?', i)) {
      const end = head.indexOf('?>', i);
      if (end < 0) return false;
      i = end + 2;
    } else if (head.startsWith('<!--', i)) {
      const end = head.indexOf('-->', i);
      if (end < 0) return false;
      i = end + 3;
    } else if (head.slice(i, i + 9).toUpperCase() === '<!DOCTYPE') {
      // 内部サブセット `[ ... ]` を含む場合はその終端より後ろの `>` を探す
      const subsetStart = head.indexOf('[', i);
      const searchFrom = subsetStart >= 0 ? head.indexOf(']', subsetStart) : i;
      if (searchFrom < 0) return false;
      const end = head.indexOf('>', searchFrom);
      if (end < 0) return false;
      i = end + 1;
    } else {
      break;
    }
  }
  return /^<svg[\s>/]/i.test(head.slice(i));
}

const CONTENT_TYPE_BY_EXT: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif'
};

/** iconPath の拡張子から配信用の Content-Type を決める */
export function iconContentType(iconPath: string): string {
  return CONTENT_TYPE_BY_EXT[path.extname(iconPath).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * iconPath（data 相対）を配信用の絶対パスへ解決する。
 * iconPath は DB 由来なので、`..` などで dataDir の外に出る値は拒否する。
 * @throws HttpError(400) dataDir の外を指している場合
 */
export function resolveIconAbsolutePath(dataDir: string, iconPath: string): string {
  const root = path.resolve(dataDir);
  const abs = path.resolve(root, iconPath);
  if (abs !== root && !abs.startsWith(root + path.sep)) {
    throw new HttpError(400, 'iconPath が不正です');
  }
  return abs;
}

const EXT_BY_FORMAT: Record<IconFormat, string> = {
  svg: 'svg',
  png: 'png',
  webp: 'webp',
  jpeg: 'jpeg',
  gif: 'gif'
};

/** アイコンのファイル名の接頭辞（`icon-<hash>.<ext>`。従来の固定名 `icon.<ext>` も同じ接頭辞で掃除の対象になる） */
export const ICON_PREFIX = 'icon';

/** ファイル名に使うハッシュの桁数（16^12 通りで、同一エンティティ内の衝突は実用上起きない） */
const HASH_LENGTH = 12;

/**
 * エンティティのアイコンを「形式維持 + 512px 上限」で保存する。
 * - svg: ラスタ化せずサニタイズしてベクタのまま保存
 * - それ以外: 512px 以下なら完全に無加工。超える場合のみ同じ形式のまま縮小する
 * - 同じ内容は同じ名前になる（ハッシュは書き出すバイト列から取る。SVG ならサニタイズ後）
 * - 古いアイコンは消さない（消すのは呼び出し側の `removeEntityIcons`）
 *
 * @param kind data ディレクトリ直下の種別フォルダ名（`platforms` / `publishers` / `creators`）
 * @returns 拡張子を含む data 相対パス（例: `platforms/12/icon-abcdef012345.png`）
 * @throws HttpError(400) 形式を判定できない / SVG のサニタイズに失敗した場合
 */
export async function saveEntityIcon(
  dataDir: string,
  kind: string,
  id: number,
  buf: Buffer
): Promise<string> {
  const format = sniffImageFormat(buf);
  if (format === null) {
    throw new HttpError(400, '対応していない画像形式です（svg / png / webp / jpeg / gif）');
  }
  const { data, format: outFormat } =
    format === 'svg'
      ? buildSvgIcon(buf)
      : await transformRasterImage(buf, format, (await readAppSettings(dataDir)).imageImport.icon);

  const hash = createHash('sha256').update(data).digest('hex').slice(0, HASH_LENGTH);
  const fileName = `${ICON_PREFIX}-${hash}.${EXT_BY_FORMAT[outFormat]}`;
  const dir = path.join(dataDir, kind, String(id));
  // mkdir → write は依存関係があるため直列（並列化しない）
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, fileName), data);
  return `${kind}/${id}/${fileName}`;
}

function buildSvgIcon(buf: Buffer): { data: Buffer; format: IconFormat } {
  const sanitized = sanitizeSvg(buf.toString('utf8'));
  if (sanitized === null) {
    throw new HttpError(400, 'SVG を安全に読み取れませんでした');
  }
  return { data: Buffer.from(sanitized, 'utf8'), format: 'svg' };
}

/**
 * エンティティの古いアイコンを掃除する。DB 更新の後に呼ぶ想定で、失敗しても投げない（警告ログのみ）。
 * ディレクトリが存在しなくても何もしない。
 *
 * `icon` で始まるファイルだけが対象（従来の固定名 `icon.png` も含む）で、他のファイルには触らない。
 *
 * @param opts.keep 残すアイコン。`saveEntityIcon` の戻り値（data 相対パス）をそのまま渡す。
 *   比較はファイル名部分だけで行うので、ファイル名だけを渡しても同じ。未指定なら `icon` で始まるファイルを全部消す
 */
export async function removeEntityIcons(
  dataDir: string,
  kind: string,
  id: number,
  opts?: { keep?: string }
): Promise<void> {
  const dir = path.join(dataDir, kind, String(id));
  const keepName = opts?.keep === undefined ? null : path.basename(opts.keep);
  try {
    const files = await fs.promises.readdir(dir).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return [] as string[];
      throw err;
    });
    // 1 件の失敗で残りの掃除を止めないよう、ファイルごとに警告へ落とす
    await Promise.all(
      files
        .filter((name) => name.startsWith(ICON_PREFIX) && name !== keepName)
        .map((name) =>
          fs.promises.unlink(path.join(dir, name)).catch((err: unknown) => {
            logger.warn('entityIcon', `Failed to delete an old icon: ${name}`, { dir, err });
          })
        )
    );
  } catch (err) {
    logger.warn('entityIcon', `Failed to clean up icons: ${dir}`, { err });
  }
}
