import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { buildThumbnailKey, type ValidatedThumbnail } from '../collectedThumbnail';
import { logger } from '../../logger';

/**
 * 届いたプランの画像の受け皿側の保存（`docs/inbox-extension.md` §18。手本は `profileImageStore.ts`）。
 *
 * 置き場: `<dataDir>/.inbox/plans/<key>/<sha256(planExternalId) 先頭16桁>-<画像 sha256 先頭12桁>.<ext>`。
 * key は `(platformId, creatorExternalId)` のハッシュ。planExternalId もパスに使わない。
 * **元のバイト列をそのまま**保存し、バナーへの縮小は結んだ時点で別のヘルパーが行う。DB に入れるパスは data 相対。
 *
 * 呼び出し順は「書く → DB 更新 → 古いものを掃除」。内容が同じなら同じ名前になるので再投函は書き込まない。
 * 結んだ後も受け皿の画像は残す（消すのは新しい画像が来たときの同じプランの古いファイルと、プラットフォーム削除時）。
 */

const LOG_MOD = 'inbox/planImageStore';

export const INBOX_PLAN_IMAGE_DIR = '.inbox/plans';

function rootDir(dataDir: string): string {
  return path.resolve(dataDir, ...INBOX_PLAN_IMAGE_DIR.split('/'));
}

function rowDir(dataDir: string, platformId: number, creatorExternalId: string): string {
  return path.join(rootDir(dataDir), buildThumbnailKey(platformId, creatorExternalId));
}

/** ファイル名の先頭（同じプランの画像を見分ける印）。planExternalId のハッシュ 16 桁 */
function planPrefix(planExternalId: string): string {
  return crypto.createHash('sha256').update(planExternalId).digest('hex').slice(0, 16) + '-';
}

/** `target` が `dir` の中（dir 自身は含まない）か */
function isInside(dir: string, target: string): boolean {
  return target.startsWith(dir + path.sep);
}

function isEnoent(err: unknown): boolean {
  return (err as NodeJS.ErrnoException).code === 'ENOENT';
}

export async function savePlanImage(
  dataDir: string,
  platformId: number,
  creatorExternalId: string,
  planExternalId: string,
  validated: ValidatedThumbnail
): Promise<{ path: string; sha256: string }> {
  const sha256 = crypto.createHash('sha256').update(validated.bytes).digest('hex');
  // format は png / webp / jpeg / gif で、そのまま拡張子になる
  const fileName = `${planPrefix(planExternalId)}${sha256.slice(0, 12)}.${validated.format}`;
  const dir = rowDir(dataDir, platformId, creatorExternalId);
  const relPath = `${INBOX_PLAN_IMAGE_DIR}/${path.basename(dir)}/${fileName}`;
  const abs = path.join(dir, fileName);

  // 既にあれば書かずに mtime だけ新しくする。同じ内容の再投函で mtime が古いままだと、
  // 孤児掃除の猶予が効かず、使われ始めたファイルを消しうる
  try {
    const now = new Date();
    await fs.promises.utimes(abs, now, now);
    return { path: relPath, sha256 };
  } catch (err) {
    if (!isEnoent(err)) throw err;
  }
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(abs, validated.bytes);
  logger.info(LOG_MOD, 'Saved a plan image', { platformId, bytes: validated.bytes.length });
  return { path: relPath, sha256 };
}

/** 同じプランの古いファイルを消す（`keepPath` と他のプランは残す）。保存先の外を指す keepPath なら何もしない */
export async function removeStalePlanImages(
  dataDir: string,
  platformId: number,
  creatorExternalId: string,
  planExternalId: string,
  keepPath: string | null
): Promise<void> {
  const dir = rowDir(dataDir, platformId, creatorExternalId);
  let keepName: string | null = null;
  if (keepPath !== null) {
    const keepAbs = path.resolve(dataDir, keepPath);
    if (!isInside(dir, keepAbs)) {
      logger.warn(
        LOG_MOD,
        'Skipped cleaning up plan images (path is outside the storage directory)',
        {
          keepPath
        }
      );
      return;
    }
    keepName = path.basename(keepAbs);
  }

  let names: string[];
  try {
    names = await fs.promises.readdir(dir);
  } catch (err) {
    if (isEnoent(err)) return;
    throw err;
  }
  const prefix = planPrefix(planExternalId);
  for (const name of names) {
    if (!name.startsWith(prefix) || name === keepName) continue;
    try {
      await fs.promises.unlink(path.join(dir, name));
    } catch (err) {
      if (!isEnoent(err)) throw err;
    }
  }
}

/** 指定パスのファイルを消す（tx 失敗時に今回書いた分を戻す用）。保存先の外・無いファイルは何もしない */
export async function removePlanImageFile(dataDir: string, relPath: string): Promise<void> {
  const abs = path.resolve(dataDir, relPath);
  if (!isInside(rootDir(dataDir), abs)) {
    logger.warn(LOG_MOD, 'Skipped deleting a plan image (path is outside the storage directory)', {
      relPath
    });
    return;
  }
  try {
    await fs.promises.unlink(abs);
  } catch (err) {
    if (!isEnoent(err)) throw err;
  }
}

/** 支払先ごとのディレクトリを丸ごと消す（プラットフォーム削除用）。無ければ何もしない */
export async function removePlanImageDir(
  dataDir: string,
  platformId: number,
  creatorExternalId: string
): Promise<void> {
  await fs.promises.rm(rowDir(dataDir, platformId, creatorExternalId), {
    recursive: true,
    force: true
  });
}

/** 結んだ時にバナーへ写すために読む。保存先の外を指すパス・無いファイルは null */
export async function readPlanImage(dataDir: string, relPath: string): Promise<Buffer | null> {
  const abs = path.resolve(dataDir, relPath);
  if (!isInside(rootDir(dataDir), abs)) {
    logger.warn(LOG_MOD, 'Skipped reading a plan image (path is outside the storage directory)', {
      relPath
    });
    return null;
  }
  try {
    return await fs.promises.readFile(abs);
  } catch (err) {
    if (isEnoent(err)) return null;
    throw err;
  }
}

export interface ExistingPlanImage {
  planExternalId: string;
  imagePath: string | null;
  imageHash: string | null;
}

export interface SavedPlanImage {
  planExternalId: string;
  path: string;
  sha256: string;
}

export interface PlanImageChanges {
  /** 行へ書く画像（新しい行・内容が違う行）。同じ内容は入れない */
  updates: SavedPlanImage[];
  /** 更新後に消す前のファイル（同じプランで画像が入れ替わった分）。DB 更新が済んでから消す */
  stale: Array<{ planExternalId: string; path: string }>;
}

/**
 * 今回届いた画像と既存の行を突き合わせ、tx 内で更新する列と掃除するファイルを決める純関数。
 * 画像の無いプランは `images` に入らないので触らない（前の画像を残す）。
 */
export function planImageChanges(
  existing: readonly ExistingPlanImage[],
  images: readonly SavedPlanImage[]
): PlanImageChanges {
  const byId = new Map<string, ExistingPlanImage>();
  for (const e of existing) byId.set(e.planExternalId, e);
  const updates: SavedPlanImage[] = [];
  const stale: PlanImageChanges['stale'] = [];
  for (const img of images) {
    const prev = byId.get(img.planExternalId);
    if (prev && prev.imageHash === img.sha256 && prev.imagePath === img.path) continue;
    updates.push(img);
    if (prev?.imagePath && prev.imagePath !== img.path) {
      stale.push({ planExternalId: img.planExternalId, path: prev.imagePath });
    }
  }
  return { updates, stale };
}
