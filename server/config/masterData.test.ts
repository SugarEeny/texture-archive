import { describe, it, expect } from 'vitest';
import { ARCHIVE_TYPE_ASSIGNMENTS } from './masterData';

/** 拡張子ごとに既定の印が付いた作品形式（ドロップ時に自動で入る作品形式の元） */
function defaultsByExtension(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const [contentTypeId, archiveTypeId, isDefault] of ARCHIVE_TYPE_ASSIGNMENTS) {
    if (!isDefault) continue;
    map.set(archiveTypeId, [...(map.get(archiveTypeId) ?? []), contentTypeId]);
  }
  return map;
}

describe('ARCHIVE_TYPE_ASSIGNMENTS の既定の印', () => {
  it('1 つの拡張子に既定は高々 1 つ（複数あると行の順で決まってしまう）', () => {
    const dup = [...defaultsByExtension()].filter(([, ids]) => ids.length > 1);
    expect(dup).toEqual([]);
  });

  it.each([
    ['mp4', 'video'],
    ['mkv', 'video'],
    ['avi', 'video'],
    ['mov', 'video'],
    ['wmv', 'video'],
    ['webm', 'video'],
    ['flv', 'video'],
    ['m4v', 'video'],
    ['mp3', 'voice'],
    ['flac', 'voice'],
    ['wav', 'voice'],
    ['aac', 'voice'],
    ['ogg', 'voice'],
    ['wma', 'voice'],
    ['m4a', 'voice'],
    ['opus', 'voice'],
    ['pdf', 'manga'],
    ['txt', 'novel'],
    ['epub', 'novel'],
    ['cbz', 'manga'],
    ['jpg', 'image'],
    ['rar', 'files']
  ])('%s の既定は %s', (ext, contentTypeId) => {
    expect(defaultsByExtension().get(ext)).toEqual([contentTypeId]);
  });

  it('zip には既定を付けない（マンガ / ゲーム / CG / 小説のどれかは人が選ぶ）', () => {
    expect(defaultsByExtension().get('zip')).toBeUndefined();
  });
});
