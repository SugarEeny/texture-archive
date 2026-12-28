// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  MAX_ARCHIVE_ENTRY_COUNT,
  MAX_ARCHIVE_EXPANSION_RATIO,
  MAX_ENTRY_READ_BYTES,
  ArchiveEntryTooLargeError,
  assertEntryReadable,
  checkArchiveLimits
} from './archiveLimits';
import { HttpError } from './HttpError';

describe('checkArchiveLimits', () => {
  it('上限ちょうどは通る', () => {
    expect(
      checkArchiveLimits(
        {
          entryCount: MAX_ARCHIVE_ENTRY_COUNT,
          totalUncompressedSize: 1000 * MAX_ARCHIVE_EXPANSION_RATIO,
          fileSize: 1000
        },
        'a.cbz'
      )
    ).toBeNull();
  });

  it('エントリ数が上限を超えるとエラー', () => {
    const err = checkArchiveLimits(
      { entryCount: MAX_ARCHIVE_ENTRY_COUNT + 1, totalUncompressedSize: 10, fileSize: 10 },
      'a.cbz'
    );
    expect(err).toContain('エントリ数');
    expect(err).toContain('a.cbz');
  });

  it('展開率が上限を超えるとエラー', () => {
    const err = checkArchiveLimits(
      {
        entryCount: 1,
        totalUncompressedSize: 1000 * MAX_ARCHIVE_EXPANSION_RATIO + 1,
        fileSize: 1000
      },
      'b.zip'
    );
    expect(err).toContain('展開後サイズ');
  });

  it('fileSize 0 は展開率を判定しない', () => {
    expect(
      checkArchiveLimits({ entryCount: 0, totalUncompressedSize: 0, fileSize: 0 }, 'c.zip')
    ).toBeNull();
  });
});

describe('assertEntryReadable', () => {
  it('上限ちょうどは通る', () => {
    expect(() =>
      assertEntryReadable({ filename: 'a.png', uncompressedSize: MAX_ENTRY_READ_BYTES })
    ).not.toThrow();
  });

  it('上限超過は ArchiveEntryTooLargeError', () => {
    expect(() =>
      assertEntryReadable({ filename: 'a.png', uncompressedSize: MAX_ENTRY_READ_BYTES + 1 })
    ).toThrow(ArchiveEntryTooLargeError);
  });

  it('エラーは HttpError(413)', () => {
    try {
      assertEntryReadable({ filename: 'a.png', uncompressedSize: MAX_ENTRY_READ_BYTES + 1 });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(HttpError);
      expect((e as HttpError).status).toBe(413);
    }
  });
});
