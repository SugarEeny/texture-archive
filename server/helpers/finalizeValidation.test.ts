// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  isImageContentType,
  validateFileExtensions,
  validateSlotFiles
} from './finalizeValidation';

vi.mock('./archiveEntries', () => ({
  isArchiveFile: (f: string) => f.endsWith('.cbz') || f.endsWith('.zip'),
  inspectArchive: vi.fn()
}));

import { inspectArchive } from './archiveEntries';
import { MAX_ARCHIVE_ENTRY_COUNT, MAX_ARCHIVE_EXPANSION_RATIO } from './archiveLimits';

function inspection(entries: { name: string; size: number }[], stats = {}) {
  return {
    entries,
    stats: { entryCount: entries.length, totalUncompressedSize: 300, fileSize: 300, ...stats }
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('validateFileExtensions', () => {
  it.each([
    ['novel', ['story.zip'], null],
    ['novel', ['story.mp4'], '非対応'],
    ['video', ['movie.mp4'], null],
    ['video', ['movie.txt'], '非対応'],
    ['audio', ['track.mp3'], null],
    ['audio', ['track.exe'], '非対応'],
    ['voice', ['voice.flac'], null],
    ['novel', ['book.epub'], null],
    ['novel', ['book.exe'], '非対応'],
    ['article', ['anything.txt'], 'ファイルを持てません'],
    ['files', ['anything.xyz'], null],
    ['other', ['anything.xyz'], null],
    [undefined, ['file.exe'], null]
  ] as const)('%s + [%s] → %s', (ct, files, expected) => {
    const err = validateFileExtensions([...files], ct as string | undefined);
    if (expected === null) expect(err).toBeNull();
    else expect(err).toContain(expected);
  });

  it('拡張子の大文字小文字を区別しない', () => {
    expect(validateFileExtensions(['track.MP3'], 'audio')).toBeNull();
  });

  it('novel の ZIP 大文字 → null', () => {
    expect(validateFileExtensions(['Archive.ZIP'], 'novel')).toBeNull();
  });

  it('無効ファイルが複数あるとき → エラー文字列を返す', () => {
    const err = validateFileExtensions(['a.exe', 'b.dll', 'c.bat', 'd.cmd'], 'video');
    expect(err).not.toBeNull();
  });
});

describe('isImageContentType', () => {
  it.each([['manga'], ['cg'], ['image']])('%s → true', (ct) => {
    expect(isImageContentType(ct)).toBe(true);
  });
  it.each([['video'], ['audio'], ['novel'], [undefined]])('%s → false', (ct) => {
    expect(isImageContentType(ct as string | undefined)).toBe(false);
  });
});

describe('validateSlotFiles', () => {
  it('files タイプ（無制限）はバリデーションをスキップして null を返す', async () => {
    expect(await validateSlotFiles('/dir', ['a.zip', 'b.cbz'], 'files')).toBeNull();
  });

  it('アーカイブが2つ以上のとき → エラー文字列を返す', async () => {
    const err = await validateSlotFiles('/dir', ['a.zip', 'b.cbz'], 'manga');
    expect(err).not.toBeNull();
    expect(err).toContain('1つのみ');
  });

  it('novel に zip が 2 つ → 拒否される', async () => {
    const err = await validateSlotFiles('/dir', ['a.zip', 'b.zip'], 'novel');
    expect(err).toContain('アーカイブ');
    expect(err).toContain('novel');
  });

  it('残す既存の書庫と合算する（novel: 既存 zip + 新しい zip → 拒否 / files は許可）', async () => {
    expect(await validateSlotFiles('/dir', ['b.zip'], 'novel', ['a.zip'])).not.toBeNull();
    expect(await validateSlotFiles('/dir', ['b.zip'], 'files', ['a.zip'])).toBeNull();
  });

  it('画像系も既存の cbz + 新しい zip を拒否し、既存 cbz + 新しい画像（ページ追加）は許可する', async () => {
    expect(await validateSlotFiles('/dir', ['b.zip'], 'manga', ['1.cbz'])).toContain('1つのみ');
    expect(await validateSlotFiles('/dir', ['p3.jpg'], 'manga', ['1.cbz'])).toBeNull();
  });

  it('novel に zip が 1 つ → 許可される', async () => {
    expect(await validateSlotFiles('/dir', ['a.zip'], 'novel')).toBeNull();
  });

  it('作品形式が未指定なら書庫が 2 つでも検査しない（形式が確定してから弾く）', async () => {
    expect(await validateSlotFiles('/dir', ['a.zip', 'b.zip'], undefined)).toBeNull();
  });

  it('アーカイブと画像が混在のとき → エラー文字列を返す', async () => {
    const err = await validateSlotFiles('/dir', ['a.cbz', 'img.jpg'], 'cg');
    expect(err).not.toBeNull();
    expect(err).toContain('混在');
  });

  it('空アーカイブ（エントリ0件）のとき → エラー文字列を返す', async () => {
    vi.mocked(inspectArchive).mockResolvedValueOnce(inspection([]));
    const err = await validateSlotFiles('/dir', ['a.cbz'], 'manga');
    expect(err).not.toBeNull();
    expect(err).toContain('空');
  });

  it('アーカイブ内に画像以外のファイルがあるとき → エラー文字列にファイル名を含む', async () => {
    vi.mocked(inspectArchive).mockResolvedValueOnce(
      inspection([
        { name: 'page1.jpg', size: 100 },
        { name: 'readme.txt', size: 50 }
      ])
    );
    const err = await validateSlotFiles('/dir', ['a.cbz'], 'cg');
    expect(err).not.toBeNull();
    expect(err).toContain('readme.txt');
  });

  it('正常: 画像のみのアーカイブ → null を返す', async () => {
    vi.mocked(inspectArchive).mockResolvedValueOnce(
      inspection([
        { name: 'page1.jpg', size: 100 },
        { name: 'page2.png', size: 200 }
      ])
    );
    expect(await validateSlotFiles('/dir', ['book.cbz'], 'manga')).toBeNull();
  });

  it('inspectArchive が null（壊れた zip・重なったエントリ）→ エラー', async () => {
    vi.mocked(inspectArchive).mockResolvedValueOnce(null);
    expect(await validateSlotFiles('/dir', ['a.cbz'], 'manga')).not.toBeNull();
  });

  it('エントリ数が上限超過 → エラー', async () => {
    vi.mocked(inspectArchive).mockResolvedValueOnce(
      inspection([{ name: 'p.jpg', size: 1 }], { entryCount: MAX_ARCHIVE_ENTRY_COUNT + 1 })
    );
    const err = await validateSlotFiles('/dir', ['a.cbz'], 'manga');
    expect(err).toContain('エントリ数');
  });

  it('展開率が上限超過 → エラー', async () => {
    vi.mocked(inspectArchive).mockResolvedValueOnce(
      inspection([{ name: 'p.jpg', size: 1 }], {
        fileSize: 10,
        totalUncompressedSize: 10 * MAX_ARCHIVE_EXPANSION_RATIO + 1
      })
    );
    const err = await validateSlotFiles('/dir', ['a.cbz'], 'cg');
    expect(err).toContain('展開後サイズ');
  });

  it('正常: アーカイブなし画像のみ → null を返す', async () => {
    expect(await validateSlotFiles('/dir', ['img1.jpg', 'img2.png'], 'image')).toBeNull();
  });

  it('正常: ファイルなし → null を返す', async () => {
    expect(await validateSlotFiles('/dir', [], 'manga')).toBeNull();
  });

  it('novel スロットに非対応ファイル → エラー', async () => {
    const err = await validateSlotFiles('/dir', ['story.mp4'], 'novel');
    expect(err).toContain('非対応');
  });

  it('video スロットに正常ファイル → null', async () => {
    expect(await validateSlotFiles('/dir', ['movie.mp4'], 'video')).toBeNull();
  });

  it.each([['manga'], ['cg']])('%s に psd を入れると拒否される', async (ct) => {
    const err = await validateSlotFiles('/dir', ['page.psd'], ct);
    expect(err).not.toBeNull();
    expect(err).toContain('psd/clip');
  });

  it('cg に clip を入れると拒否される', async () => {
    const err = await validateSlotFiles('/dir', ['page.clip'], 'cg');
    expect(err).not.toBeNull();
    expect(err).toContain('psd/clip');
  });

  it('image で cbz と psd が混在すると拒否される', async () => {
    const err = await validateSlotFiles('/dir', ['a.cbz', 'b.psd'], 'image');
    expect(err).not.toBeNull();
    expect(err).toContain('混在');
  });

  it('正常: image で jpg と psd が混在しても null（jpg/png と混在可）', async () => {
    expect(await validateSlotFiles('/dir', ['img1.jpg', 'page.psd'], 'image')).toBeNull();
  });

  it('正常: image で psd/clip のみでも null', async () => {
    expect(await validateSlotFiles('/dir', ['page1.psd', 'page2.clip'], 'image')).toBeNull();
  });
});
