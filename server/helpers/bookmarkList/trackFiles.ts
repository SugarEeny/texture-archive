import type { PrismaClient } from '../prismaClient';
import type { BookmarkListFileDto, BookmarkListItemDto } from './schema';

interface PlayableContent {
  id: number;
  fileSourceContentId: number | null;
}

/**
 * 1 クエリで引く作品の数。作品ごとの条件を OR で並べるので、作品の数だけ式が深くなり、
 * 1,000 作品で SQLite の上限に当たる
 */
const WORKS_PER_QUERY = 200;

/**
 * 音声・動画の項目が指す (contentId, fileIndex) のファイル情報をまとめて引く。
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

  const sources = [...bySource];
  const parts = Array.from({ length: Math.ceil(sources.length / WORKS_PER_QUERY) }, (_, i) =>
    sources.slice(i * WORKS_PER_QUERY, (i + 1) * WORKS_PER_QUERY)
  );
  const rowsByPart = await Promise.all(
    parts.map((part) =>
      db.contentFile.findMany({
        where: {
          OR: part.map(([contentId, indexes]) => ({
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
      })
    )
  );
  const found = new Map(rowsByPart.flat().map((r) => [`${r.contentId}:${r.fileIndex}`, r]));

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
