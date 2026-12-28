import * as fs from 'fs';
import * as path from 'path';
import type { PrismaClient } from '../../prismaClient';
import { INBOX_THUMBNAIL_DIR } from '../../inbox/collectedThumbnail';
import { ScanSemaphore, SCAN_CONCURRENCY, withSem } from './walk';

/**
 * 孤立とみなすまでの経過時間。
 *
 * 投函（`POST /inbox/collected`）は「行を作る → ファイルを書く → `thumbnailPath` を
 * UPDATE」の順で進むため、**書いた直後は DB がまだそのファイルを指していない瞬間がある**。
 * この窓で消すと、投函が完了した途端に正規のサムネイルを壊してしまう。
 * 5 分あれば通常のリクエスト処理時間を大きく超えるため十分なマージンになる
 * （`transcodeLeftovers.ts` の `TRANSCODE_STALE_MS` と同じ考え方）。
 */
export const INBOX_THUMBNAIL_ORPHAN_GRACE_MS = 5 * 60_000;

export interface InboxThumbnailOrphan {
  /** `.inbox/thumbnails` 直下のファイル名 */
  name: string;
  bytes: number;
}

/**
 * 消してよい孤児かを判定する純粋関数。
 * ①DB のどの `thumbnailPath` からも参照されていない ②十分に古い（投函の途中を消さない）
 *
 * 名前のパターン検査はしない —— DB が指していれば守られ、指していなければ
 * 孤児として消してよいという判定だけで閉じている。
 */
export function isOrphanThumbnailFile(input: {
  name: string;
  referenced: ReadonlySet<string>;
  mtimeMs: number;
  now: number;
}): boolean {
  if (input.referenced.has(input.name)) return false;
  return input.now - input.mtimeMs >= INBOX_THUMBNAIL_ORPHAN_GRACE_MS;
}

/**
 * `.inbox/thumbnails` 配下の孤立ファイル一覧。
 *
 * 走査は直下のファイルだけ（`saveCollectedThumbnail` がディレクトリを掘らずフラットに
 * 置く構成のため、ディレクトリが混ざっていれば無視する）。DB 参照は 1 回だけ行い、
 * `path.basename()` で正規化した `Set` と突き合わせる（`find` による O(n×m) を避ける）。
 */
export async function listInboxThumbnailOrphans(
  dataDir: string,
  db: PrismaClient,
  now: number = Date.now()
): Promise<{ items: InboxThumbnailOrphan[]; bytes: number }> {
  const root = path.join(dataDir, ...INBOX_THUMBNAIL_DIR.split('/'));
  const entries = await fs.promises.readdir(root, { withFileTypes: true }).catch(() => null);
  if (!entries) return { items: [], bytes: 0 };

  const rows = await db.collectedMetadata.findMany({
    where: { thumbnailPath: { not: null } },
    select: { thumbnailPath: true }
  });
  const referenced = new Set(
    rows
      .map((row) => row.thumbnailPath)
      .filter((value): value is string => value !== null)
      .map((value) => path.basename(value))
  );

  const sem = new ScanSemaphore(SCAN_CONCURRENCY);
  const judged = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(async (entry) => {
        const abs = path.join(root, entry.name);
        const stats = await withSem(sem, () => fs.promises.stat(abs).catch(() => null));
        if (!stats) return null;
        if (!isOrphanThumbnailFile({ name: entry.name, referenced, mtimeMs: stats.mtimeMs, now })) {
          return null;
        }
        return { name: entry.name, bytes: stats.size };
      })
  );

  const items = judged.filter((item): item is InboxThumbnailOrphan => item !== null);
  const bytes = items.reduce((sum, item) => sum + item.bytes, 0);
  return { items, bytes };
}
