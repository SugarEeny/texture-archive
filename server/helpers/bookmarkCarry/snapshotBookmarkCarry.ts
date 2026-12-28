import type { PrismaClient } from '../prismaClient';
import type { CarryBookmark } from './planBookmarkCarry';

export interface CarrySnapshotFile {
  fileIndex: number;
  fileName: string | null;
  length: number | null;
}

export interface CarrySnapshotImage {
  filePath: string | null;
  fileName: string | null;
  fileIndex: number;
  entryIndex: number | null;
  pHash64: string;
  pHash256: string;
}

/** 動画の代表フレーム。fileIndex は旧 ContentFile でファイル名・尺へ引き直してある */
export interface CarrySnapshotVideoPoint {
  fileName: string;
  length: number;
  posMs: number;
  hash: string;
}

/** 上げ直しで消える前の、付け替えに必要な状態 */
export interface BookmarkCarrySnapshot {
  bookmarks: CarryBookmark[];
  files: CarrySnapshotFile[];
  images: CarrySnapshotImage[];
  videoPoints: CarrySnapshotVideoPoint[];
}

/** 付け替え前の状態を読む。ファイル・ImageMeta を作り直す前に呼ぶこと */
export async function snapshotBookmarkCarry(
  db: PrismaClient,
  contentId: number
): Promise<BookmarkCarrySnapshot> {
  const [bookmarks, files, images, fingerprints] = await Promise.all([
    db.contentBookmark.findMany({
      where: { contentId },
      select: {
        id: true,
        userId: true,
        kind: true,
        fileIndex: true,
        positionStart: true,
        positionEnd: true,
        filePath: true,
        fileName: true,
        comment: true
      }
    }),
    db.contentFile.findMany({
      where: { contentId },
      select: { fileIndex: true, fileName: true, length: true },
      orderBy: { fileIndex: 'asc' }
    }),
    db.imageMeta.findMany({
      where: { contentId },
      select: {
        filePath: true,
        fileName: true,
        fileIndex: true,
        entryIndex: true,
        pHash64: true,
        pHash256: true
      },
      orderBy: [{ fileIndex: 'asc' }, { entryIndex: 'asc' }]
    }),
    db.contentFingerprint.findMany({
      where: { contentId, kind: 'video' },
      select: { fileIndex: true, posMs: true, hash: true },
      orderBy: { ordinal: 'asc' }
    })
  ]);
  // 付け替えの時点では ContentFile が書き換わっているので、今のうちにファイル名・尺へ引き直す
  const fileByIndex = new Map(files.map((f) => [f.fileIndex, f]));
  const videoPoints: CarrySnapshotVideoPoint[] = [];
  for (const fp of fingerprints) {
    const f = fp.fileIndex === null ? undefined : fileByIndex.get(fp.fileIndex);
    if (f?.fileName && f.length && f.length > 0 && fp.posMs !== null) {
      videoPoints.push({ fileName: f.fileName, length: f.length, posMs: fp.posMs, hash: fp.hash });
    }
  }
  return { bookmarks, files, images, videoPoints };
}
