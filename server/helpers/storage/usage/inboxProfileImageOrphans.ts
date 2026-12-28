import * as fs from 'fs';
import * as path from 'path';
import type { PrismaClient } from '../../prismaClient';
import { logger } from '../../logger';
import { INBOX_CREATOR_PROFILE_DIR } from '../../inbox/creatorProfiles/profileImageStore';
import { INBOX_PUBLISHER_PROFILE_DIR } from '../../inbox/publisherProfiles/publisherProfileStore';
import { INBOX_PLAN_IMAGE_DIR } from '../../inbox/plans/planImageStore';
import { INBOX_THUMBNAIL_ORPHAN_GRACE_MS } from './inboxThumbnailOrphans';
import { ScanSemaphore, SCAN_CONCURRENCY, withSem } from './walk';

const LOG_MOD = 'inboxProfileImageOrphans';

/**
 * 取り込みのプロフィール・プランの画像（受け皿側の元画像）の孤児。
 *
 * 置き場は `<root>/<key>/<ファイル>`（key = 16 進 32 桁）。DB の参照列（data 相対パス）に
 * 無いファイルが孤児で、差し替え・行の削除・保存途中の失敗で残る。
 * 保存は「ファイルを書く → DB トランザクション → 古いファイルの掃除」の順なので、
 * 書いた直後は DB がまだ指していない。サムネイルと同じ猶予（5 分）を置く。
 * 同じ内容の再投函は保存側が mtime を更新するので、使われ始めたファイルは猶予で守られる。
 * Creator / Publisher / プランへ反映済みの画像はコピーなので、ここを消しても影響しない。
 */

interface Store {
  /** data 相対の置き場 */
  root: string;
  /** その置き場を指す参照パス（data 相対）を返す */
  referencedPaths: (db: PrismaClient) => Promise<(string | null)[]>;
}

const STORES: readonly Store[] = [
  {
    root: INBOX_CREATOR_PROFILE_DIR,
    referencedPaths: async (db) => {
      const rows = await db.collectedCreatorProfile.findMany({
        select: { iconPath: true, coverPath: true }
      });
      return rows.flatMap((r) => [r.iconPath, r.coverPath]);
    }
  },
  {
    root: INBOX_PUBLISHER_PROFILE_DIR,
    referencedPaths: async (db) => {
      const rows = await db.collectedPublisherProfile.findMany({ select: { iconPath: true } });
      return rows.map((r) => r.iconPath);
    }
  },
  {
    root: INBOX_PLAN_IMAGE_DIR,
    // goneAt 付きの行も参照し続ける（絞り込まない）
    referencedPaths: async (db) => {
      const rows = await db.collectedPlan.findMany({ select: { imagePath: true } });
      return rows.map((r) => r.imagePath);
    }
  }
];

const KEY_DIR_PATTERN = /^[0-9a-f]{32}$/;

export interface InboxProfileImageOrphan {
  /** data 相対パス */
  relPath: string;
  bytes: number;
}

/** 消してよい孤児か。参照されていれば false、猶予未満でも false */
export function isOrphanInboxImage(input: {
  relPath: string;
  referenced: ReadonlySet<string>;
  mtimeMs: number;
  now: number;
}): boolean {
  if (input.referenced.has(input.relPath)) return false;
  return input.now - input.mtimeMs >= INBOX_THUMBNAIL_ORPHAN_GRACE_MS;
}

async function loadReferenced(db: PrismaClient): Promise<Set<string>> {
  const lists = await Promise.all(STORES.map((s) => s.referencedPaths(db)));
  const set = new Set<string>();
  for (const list of lists) {
    for (const value of list) {
      if (value !== null) set.add(path.posix.normalize(value));
    }
  }
  return set;
}

async function listOne(
  dataDir: string,
  root: string,
  referenced: ReadonlySet<string>,
  now: number,
  sem: ScanSemaphore
): Promise<InboxProfileImageOrphan[]> {
  const rootAbs = path.join(dataDir, ...root.split('/'));
  const keyDirs = await fs.promises.readdir(rootAbs, { withFileTypes: true }).catch(() => null);
  if (!keyDirs) return [];

  const perDir = await Promise.all(
    keyDirs
      .filter((e) => e.isDirectory() && KEY_DIR_PATTERN.test(e.name))
      .map(async (keyDir) => {
        const files = await fs.promises
          .readdir(path.join(rootAbs, keyDir.name), { withFileTypes: true })
          .catch(() => []);
        const judged = await Promise.all(
          files
            .filter((f) => f.isFile())
            .map(async (file): Promise<InboxProfileImageOrphan | null> => {
              const relPath = `${root}/${keyDir.name}/${file.name}`;
              const abs = path.join(rootAbs, keyDir.name, file.name);
              const stats = await withSem(sem, () => fs.promises.stat(abs).catch(() => null));
              if (!stats) return null;
              if (!isOrphanInboxImage({ relPath, referenced, mtimeMs: stats.mtimeMs, now })) {
                return null;
              }
              return { relPath, bytes: stats.size };
            })
        );
        return judged.filter((i): i is InboxProfileImageOrphan => i !== null);
      })
  );
  return perDir.flat();
}

/** 3 つの置き場の孤児をまとめて下見する（件数・バイト数の表示用） */
export async function listInboxProfileImageOrphans(
  dataDir: string,
  db: PrismaClient,
  now: number = Date.now()
): Promise<{ items: InboxProfileImageOrphan[]; bytes: number }> {
  const referenced = await loadReferenced(db);
  const sem = new ScanSemaphore(SCAN_CONCURRENCY);
  const lists = await Promise.all(
    STORES.map((s) => listOne(dataDir, s.root, referenced, now, sem))
  );
  const items = lists.flat();
  const bytes = items.reduce((sum, item) => sum + item.bytes, 0);
  return { items, bytes };
}

/**
 * 孤児を削除する。**削除の直前に判定し直す**（下見の結果は使わず取り直すので、
 * 下見の後に DB が参照し始めたファイルは消えない）。空になったキーのディレクトリも
 * best-effort で消す。個々の失敗は警告ログだけで続行する。
 */
export async function cleanupInboxProfileImageOrphans(
  dataDir: string,
  db: PrismaClient,
  now: number = Date.now()
): Promise<{ deletedCount: number; deletedBytes: number }> {
  const { items } = await listInboxProfileImageOrphans(dataDir, db, now);

  let deletedCount = 0;
  let deletedBytes = 0;
  const dirs = new Set<string>();
  for (const item of items) {
    const abs = path.join(dataDir, ...item.relPath.split('/'));
    try {
      await fs.promises.unlink(abs);
      deletedCount += 1;
      deletedBytes += item.bytes;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        logger.warn(LOG_MOD, 'Failed to delete an orphaned image', { relPath: item.relPath });
      }
    }
    dirs.add(path.dirname(abs));
  }
  for (const dir of dirs) {
    try {
      await fs.promises.rmdir(dir);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'ENOTEMPTY' && code !== 'ENOENT') {
        logger.warn(LOG_MOD, 'Failed to delete an empty directory', { dir });
      }
    }
  }
  return { deletedCount, deletedBytes };
}
