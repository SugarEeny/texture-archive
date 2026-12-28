import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { buildThumbnailKey, type ValidatedThumbnail } from '../collectedThumbnail';
import { logger } from '../../logger';

/**
 * プロフィール画像（アイコン / カバー）の受け皿側の保存（`docs/inbox-extension.md` §20 / §21）。
 *
 * 置き場: `<dataDir>/<root>/<key>/<slot>-<sha256 先頭12桁>.<ext>`。root はクリエイター
 * （`.inbox/creator-profiles`）とパブリッシャーで分ける。key は `(platformId, externalId)` のハッシュ
 * （externalId をパスに使わない）。**元のバイト列をそのまま**保存し、縮小は反映時に別のヘルパーが行う。
 * DB に入れるパスは data 相対。
 *
 * 呼び出し順は「書く → DB 更新 → 古いものを掃除」。内容が同じなら同じ名前になるので再投函は書き込まない。
 */

const LOG_MOD = 'inbox/profileImageStore';

export const INBOX_CREATOR_PROFILE_DIR = '.inbox/creator-profiles';

export type ProfileImageSlot = 'icon' | 'cover';

/** `target` が `dir` の中（dir 自身は含まない）か */
function isInside(dir: string, target: string): boolean {
  return target.startsWith(dir + path.sep);
}

function isEnoent(err: unknown): boolean {
  return (err as NodeJS.ErrnoException).code === 'ENOENT';
}

/** 置き場 `rootRel`（data 相対）ごとの保存・掃除・読み込み */
export function createProfileImageStore(rootRel: string) {
  function rootDir(dataDir: string): string {
    return path.resolve(dataDir, ...rootRel.split('/'));
  }

  function rowDir(dataDir: string, platformId: number, externalId: string): string {
    return path.join(rootDir(dataDir), buildThumbnailKey(platformId, externalId));
  }

  async function save(
    dataDir: string,
    platformId: number,
    externalId: string,
    slot: ProfileImageSlot,
    validated: ValidatedThumbnail
  ): Promise<{ path: string; sha256: string }> {
    const sha256 = crypto.createHash('sha256').update(validated.bytes).digest('hex');
    // format は png / webp / jpeg / gif で、そのまま拡張子になる
    const fileName = `${slot}-${sha256.slice(0, 12)}.${validated.format}`;
    const dir = rowDir(dataDir, platformId, externalId);
    const relPath = `${rootRel}/${path.basename(dir)}/${fileName}`;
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
    logger.info(LOG_MOD, 'Saved a profile image', {
      platformId,
      slot,
      bytes: validated.bytes.length
    });
    return { path: relPath, sha256 };
  }

  /** 同じ slot の古いファイルを消す（`keepPath` と他の slot は残す）。保存先の外を指す keepPath なら何もしない */
  async function removeStale(
    dataDir: string,
    platformId: number,
    externalId: string,
    slot: ProfileImageSlot,
    keepPath: string | null
  ): Promise<void> {
    const dir = rowDir(dataDir, platformId, externalId);
    let keepName: string | null = null;
    if (keepPath !== null) {
      const keepAbs = path.resolve(dataDir, keepPath);
      if (!isInside(dir, keepAbs)) {
        logger.warn(
          LOG_MOD,
          'Skipped cleaning up profile images (path is outside the storage directory)',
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
    const prefix = `${slot}-`;
    for (const name of names) {
      if (!name.startsWith(prefix) || name === keepName) continue;
      try {
        await fs.promises.unlink(path.join(dir, name));
      } catch (err) {
        if (!isEnoent(err)) throw err;
      }
    }
  }

  /** 行ごとのディレクトリを丸ごと消す（プラットフォーム削除用）。無ければ何もしない */
  async function removeDir(dataDir: string, platformId: number, externalId: string): Promise<void> {
    await fs.promises.rm(rowDir(dataDir, platformId, externalId), { recursive: true, force: true });
  }

  /** 反映時に読む。保存先の外を指すパス・無いファイルは null */
  async function read(dataDir: string, relPath: string): Promise<Buffer | null> {
    const abs = path.resolve(dataDir, relPath);
    if (!isInside(rootDir(dataDir), abs)) {
      logger.warn(
        LOG_MOD,
        'Skipped reading a profile image (path is outside the storage directory)',
        {
          relPath
        }
      );
      return null;
    }
    try {
      return await fs.promises.readFile(abs);
    } catch (err) {
      if (isEnoent(err)) return null;
      throw err;
    }
  }

  return { save, removeStale, removeDir, read };
}

export type ProfileImageStore = ReturnType<typeof createProfileImageStore>;

const creatorStore = createProfileImageStore(INBOX_CREATOR_PROFILE_DIR);

/** クリエイターのプロフィール（§20）の置き場 */
export const saveProfileImage = creatorStore.save;
export const removeStaleProfileImages = creatorStore.removeStale;
export const removeProfileImageDir = creatorStore.removeDir;
export const readProfileImage = creatorStore.read;
