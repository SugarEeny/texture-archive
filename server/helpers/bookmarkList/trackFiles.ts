import type { PrismaClient } from '../prismaClient';
import type { BookmarkListFileDto, BookmarkListItemDto } from './schema';

interface PlayableContent {
  id: number;
  fileSourceContentId: number | null;
}

/**
 * 音声・動画の項目が指す (contentId, fileIndex) のファイル情報を 1 クエリで引く。
 * 実体を借りている作品（fileSourceContentId）は貸し手の ContentFile を見る。
 */
export async function fetchTrackFiles(
  db: PrismaClient,
  playable: PlayableContent[],
  items: BookmarkListItemDto[]
): Promise<BookmarkListFileDto[]> {
  const sourceOf = new Map(playable.map((c) => [c.id, c.fileSourceContentId ?? c.id]));
  const wanted = new Map<string, { contentId: number; fileIndex: number }>();
  const bySource = new Map<number, Set<number>>();
  for (const item of items) {
    const source = sourceOf.get(item.contentId);
    if (source === undefined || item.unavailable) continue;
    wanted.set(`${item.contentId}:${item.fileIndex}`, {
      contentId: item.contentId,
      fileIndex: item.fileIndex
    });
    const set = bySource.get(source) ?? new Set<number>();
    set.add(item.fileIndex);
    bySource.set(source, set);
  }
  if (wanted.size === 0) return [];

  const rows = await db.contentFile.findMany({
    where: {
      OR: [...bySource].map(([contentId, indexes]) => ({
        contentId,
        fileIndex: { in: [...indexes] }
      }))
    },
    select: {
      contentId: true,
      fileIndex: true,
      fileName: true,
      length: true,
      trackTitle: true,
      trackArtist: true,
      originalName: true
    }
  });
  const found = new Map(rows.map((r) => [`${r.contentId}:${r.fileIndex}`, r]));

  const out: BookmarkListFileDto[] = [];
  for (const { contentId, fileIndex } of wanted.values()) {
    const row = found.get(`${sourceOf.get(contentId)}:${fileIndex}`);
    if (!row) continue;
    out.push({
      contentId,
      fileIndex,
      fileName: row.fileName,
      durationMs: row.length,
      trackTitle: row.trackTitle,
      trackArtist: row.trackArtist,
      originalName: row.originalName
    });
  }
  return out;
}
