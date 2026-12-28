import { describe, it, expect } from 'vitest';
import { computeCompatibleContentTypes } from './contentTypeCompat';
import type { MasterData } from '../services/api';

const masterData: MasterData = {
  contentTypes: [
    { id: 'manga', name: '漫画' },
    { id: 'video', name: '動画' },
    { id: 'voice', name: '音声' },
    { id: 'files', name: 'その他' }
  ],
  archiveTypes: [],
  archiveTypeAssignments: [
    { contentTypeId: 'manga', archiveTypeId: 'cbz', isDefault: true },
    { contentTypeId: 'manga', archiveTypeId: 'jpg', isDefault: false },
    { contentTypeId: 'video', archiveTypeId: 'mp4', isDefault: true },
    { contentTypeId: 'voice', archiveTypeId: 'mp3', isDefault: true },
    // as-is は全拡張子を受け入れる（その他ファイル）
    { contentTypeId: 'files', archiveTypeId: 'as-is', isDefault: true }
  ],
  maturityRatings: [],
  creatorTypes: [],
  platforms: [],
  creatorsWithId: []
};

describe('computeCompatibleContentTypes', () => {
  it('ファイルなし → 全作品形式を返す', () => {
    const result = computeCompatibleContentTypes([], masterData);
    expect(result).toEqual(masterData.contentTypes);
  });

  it('cbz ファイル → cbz を受け入れる manga と as-is の files を返す', () => {
    const result = computeCompatibleContentTypes(['book.cbz'], masterData);
    const ids = result.map((c) => c.id);
    expect(ids).toContain('manga');
    expect(ids).toContain('files'); // as-is で受け入れる
    expect(ids).not.toContain('video');
    expect(ids).not.toContain('voice');
  });

  it('mp4 ファイル → mp4 を受け入れる video と as-is の files を返す', () => {
    const result = computeCompatibleContentTypes(['movie.mp4'], masterData);
    const ids = result.map((c) => c.id);
    expect(ids).toContain('video');
    expect(ids).toContain('files');
    expect(ids).not.toContain('manga');
    expect(ids).not.toContain('voice');
  });

  it('同じ拡張子の複数ファイル → 単一拡張子と同じ結果', () => {
    const result = computeCompatibleContentTypes(['a.cbz', 'b.cbz'], masterData);
    const ids = result.map((c) => c.id);
    expect(ids).toContain('manga');
    expect(ids).toContain('files');
    expect(ids).not.toContain('video');
  });

  it('cbz + mp4（異なる拡張子）→ 積集合 = as-is のみの files', () => {
    // cbz を受け入れるのは manga, files; mp4 を受け入れるのは video, files
    // → 積集合 = files のみ
    const result = computeCompatibleContentTypes(['book.cbz', 'movie.mp4'], masterData);
    const ids = result.map((c) => c.id);
    expect(ids).toEqual(['files']);
  });

  it('大文字拡張子も正規化して判定する', () => {
    const result = computeCompatibleContentTypes(['BOOK.CBZ'], masterData);
    const ids = result.map((c) => c.id);
    expect(ids).toContain('manga');
  });

  it('拡張子なしファイル → as-is のみの files を返す', () => {
    const result = computeCompatibleContentTypes(['noextension'], masterData);
    const ids = result.map((c) => c.id);
    // 拡張子が '' になり、archiveTypeAssignments に '' マッチなし、as-is のみ
    expect(ids).toContain('files');
    expect(ids).not.toContain('manga');
  });
});
