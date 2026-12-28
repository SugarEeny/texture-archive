/**
 * エンティティ（サブスクプラン等）の横長バナー画像を保存・掃除するヘルパー。
 *
 * 保存の型はアイコン（entityIcon.ts）と同じ（内容ハッシュ入りのファイル名・古いファイルは呼び出し側が
 * DB 更新後に消す）。別モジュールにしているのは次の違いのため。
 * - SVG を受け付けない: アイコンはサニタイズしてベクタのまま持つが、バナーはラスタ前提で
 *   ベクタで持つ利点が薄く、サニタイズ経路（XSS 対策）の保守を増やす理由が無いのでラスタ形式に限る。
 * - 加工の設定が別（imageImport.banner。既定は無加工）。ファイル名は `banner-<sha256 先頭12桁>.<ext>`
 * - 古いファイルをここでは消さない: 先に消すと DB 更新に失敗したとき参照先が消える。
 *   呼び出し側が DB 更新後に `removeEntityBanners` で掃除する。
 */

import path from 'path';
import fs from 'fs';
import { createHash } from 'crypto';
import { sniffImageFormat } from './entityIcon';
import { transformRasterImage } from './entityIcon/transformRasterImage';
import { readAppSettings } from './appSettings';
import { HttpError } from './HttpError';
import { logger } from './logger';

/** ファイル名に使うハッシュの桁数（16^12 通りで、同一エンティティ内の衝突は実用上起きない） */
const HASH_LENGTH = 12;

export const BANNER_PREFIX = 'banner';

/**
 * エンティティのバナー画像を保存する。
 * - 既定は完全に無加工（受け取ったバイト列のまま）。縮小・WebP 化は設定 imageImport.banner で選ぶ
 * - 同じ内容は同じ名前になる（ハッシュは書き出すバイト列から取る）ので、再保存しても増えない
 * - 古いバナーは消さない（消すのは呼び出し側の `removeEntityBanners`）
 *
 * @param kind data ディレクトリ直下の種別フォルダ名（例: `subscription-plans`）
 * @param buf `express.raw` の本文。本文が空のときは Buffer ではなく `{}` が来る
 * @returns 拡張子を含む data 相対パス（例: `subscription-plans/3/banner-abcdef012345.png`）
 * @throws HttpError(400) Buffer でない / 空 / SVG / 形式を判定できない / 画像として読めない場合
 */
export async function writeEntityBanner(
  dataDir: string,
  kind: string,
  id: number,
  buf: Buffer
): Promise<string> {
  if (!Buffer.isBuffer(buf) || buf.length === 0) {
    throw new HttpError(400, '画像が空です');
  }
  const format = sniffImageFormat(buf);
  if (format === 'svg') {
    throw new HttpError(400, 'SVG は使えません（png / webp / jpeg / gif）');
  }
  if (format === null) {
    throw new HttpError(400, '対応していない画像形式です（png / webp / jpeg / gif）');
  }
  const { data, format: outFormat } = await transformRasterImage(
    buf,
    format,
    (await readAppSettings(dataDir)).imageImport.banner
  );

  const hash = createHash('sha256').update(data).digest('hex').slice(0, HASH_LENGTH);
  // ラスタ形式の IconFormat 名（png / webp / jpeg / gif）はそのまま拡張子として使える
  const fileName = `${BANNER_PREFIX}-${hash}.${outFormat}`;
  const dir = path.join(dataDir, kind, String(id));
  // mkdir → write は依存関係があるため直列（並列化しない）
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, fileName), data);
  return `${kind}/${id}/${fileName}`;
}

/**
 * エンティティのバナーを掃除する。DB 更新の後に呼ぶ想定で、失敗しても投げない（警告ログのみ）。
 * ディレクトリが存在しなくても何もしない。
 *
 * @param opts.keep 残すバナー。`writeEntityBanner` の戻り値（data 相対パス）をそのまま渡す。
 *   比較はファイル名部分だけで行うので、ファイル名だけを渡しても同じ。
 *   指定すると `banner` で始まるファイルのうち keep 以外だけを消し、他のファイルには触らない。
 *   未指定ならディレクトリごと消す（`data/<kind>/<id>/` はバナー専用の前提）。
 */
export async function removeEntityBanners(
  dataDir: string,
  kind: string,
  id: number,
  opts?: { keep?: string }
): Promise<void> {
  const dir = path.join(dataDir, kind, String(id));
  try {
    if (opts?.keep === undefined) {
      await fs.promises.rm(dir, { recursive: true, force: true });
      return;
    }
    const keepName = path.basename(opts.keep);
    const files = await fs.promises.readdir(dir).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return [] as string[];
      throw err;
    });
    // 1 件の失敗で残りの掃除を止めないよう、ファイルごとに警告へ落とす
    await Promise.all(
      files
        .filter((name) => name.startsWith(BANNER_PREFIX) && name !== keepName)
        .map((name) =>
          fs.promises.unlink(path.join(dir, name)).catch((err: unknown) => {
            logger.warn('entityBanner', `Failed to delete an old banner: ${name}`, { dir, err });
          })
        )
    );
  } catch (err) {
    logger.warn('entityBanner', `Failed to clean up banners: ${dir}`, { err });
  }
}

/** クリエイターのカバー画像の保存先（`data/` 直下の種別フォルダ名）。人の登録口と拡張からの反映で共有する */
export const CREATOR_COVER_KIND = 'creator-covers';
