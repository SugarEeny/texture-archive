import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  formatSize,
  isImageFile,
  isVideoFile,
  isArchiveFile,
  classifyFile,
  getFileTypeLabel,
  isAudioFile,
  extractAudioCover,
  isReadableArchive,
  getZipEntryNames,
  isPdfFileName,
  isEntryContainerFile,
  isPreviewableEntry,
  buildPdfEntries,
  stripFileExtension
} from './fileUtils';
import type { ZipEntryInfo } from './fileUtils';

describe('formatSize', () => {
  it('バイト表示', () => {
    expect(formatSize(0)).toBe('0 B');
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(1023)).toBe('1023 B');
  });

  it('KB表示', () => {
    expect(formatSize(1024)).toBe('1.0 KB');
    expect(formatSize(2048)).toBe('2.0 KB');
    expect(formatSize(1536)).toBe('1.5 KB');
  });

  it('MB表示', () => {
    expect(formatSize(1024 * 1024)).toBe('1.0 MB');
    expect(formatSize(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('GB表示', () => {
    expect(formatSize(1024 * 1024 * 1024)).toBe('1.00 GB');
    expect(formatSize(2.5 * 1024 * 1024 * 1024)).toBe('2.50 GB');
  });

  it('TB表示', () => {
    expect(formatSize(1024 ** 4 - 1)).toBe('1024.00 GB');
    expect(formatSize(2.57 * 1024 ** 4)).toBe('2.57 TB');
  });
});

describe('isImageFile', () => {
  it.each(['photo.jpg', 'image.jpeg', 'art.png', 'anim.gif', 'pic.webp', 'img.svg'])(
    '%s は画像',
    (name) => {
      expect(isImageFile(name)).toBe(true);
    }
  );

  // psd / clip はサーバで描画する画像。ブラウザの <img> では表示できないのでプレビュー対象にしない
  it.each(['movie.mp4', 'audio.mp3', 'archive.zip', 'doc.pdf', 'art.psd', 'art.clip'])(
    '%s は画像ではない',
    (name) => {
      expect(isImageFile(name)).toBe(false);
    }
  );
});

describe('isVideoFile', () => {
  it.each([
    'movie.mp4',
    'video.webm',
    'clip.ogg',
    'screen.mov',
    'episode.mkv',
    'EPISODE.MKV',
    'clip.m4v'
  ])('%s は動画', (name) => {
    expect(isVideoFile(name)).toBe(true);
  });

  // ブラウザの <video> で再生できない形式はプレビューもフレーム切り出しもできないので含めない
  it.each(['audio.mp3', 'image.png', 'archive.zip', 'old.avi', 'old.wmv', 'old.flv'])(
    '%s は動画ではない',
    (name) => {
      expect(isVideoFile(name)).toBe(false);
    }
  );
});

describe('isArchiveFile', () => {
  it.each([
    'archive.zip',
    'comic.cbz',
    'book.cbr',
    'archive.rar',
    'archive.7z',
    'archive.cb7',
    'archive.tar',
    'archive.gz',
    'archive.bz2'
  ])('%s はアーカイブ', (name) => {
    expect(isArchiveFile(name)).toBe(true);
  });

  it.each(['movie.mp4', 'image.png', 'document.pdf'])('%s は isArchiveFile の対象外', (name) => {
    expect(isArchiveFile(name)).toBe(false);
  });
});

describe('classifyFile', () => {
  const makeFile = (name: string) => new File([], name);

  it('画像ファイルを image に分類', () => {
    expect(classifyFile(makeFile('photo.jpg'))).toBe('image');
    expect(classifyFile(makeFile('art.png'))).toBe('image');
  });

  // jpg と同じスロットに混在できるよう image に分類する（表示はサーバで描画する）
  it('psd / clip を image に分類', () => {
    expect(classifyFile(makeFile('layered.psd'))).toBe('image');
    expect(classifyFile(makeFile('LAYERED.PSD'))).toBe('image');
    expect(classifyFile(makeFile('canvas.clip'))).toBe('image');
  });

  it('音声・動画ファイルを audio_video に分類', () => {
    expect(classifyFile(makeFile('track.mp3'))).toBe('audio_video');
    expect(classifyFile(makeFile('movie.mp4'))).toBe('audio_video');
    expect(classifyFile(makeFile('audio.flac'))).toBe('audio_video');
  });

  it('アーカイブファイルを archive に分類', () => {
    expect(classifyFile(makeFile('archive.zip'))).toBe('archive');
    expect(classifyFile(makeFile('comic.cbz'))).toBe('archive');
    expect(classifyFile(makeFile('pack.7z'))).toBe('archive');
    // PDF は複数ページのコンテナとして archive 扱い
    expect(classifyFile(makeFile('document.pdf'))).toBe('archive');
  });

  it('その他のファイルを other に分類', () => {
    expect(classifyFile(makeFile('data.txt'))).toBe('other');
    expect(classifyFile(makeFile('noext'))).toBe('other');
  });
});

describe('getFileTypeLabel', () => {
  const f = (name: string) => new File([], name);

  it('画像ファイル', () => {
    expect(getFileTypeLabel([f('photo.jpg')])).toBe('画像');
    expect(getFileTypeLabel([f('art.png'), f('img.webp')])).toBe('画像');
    expect(getFileTypeLabel([f('layered.psd'), f('canvas.clip')])).toBe('画像');
  });

  it('動画ファイル', () => {
    expect(getFileTypeLabel([f('movie.mp4')])).toBe('動画');
    expect(getFileTypeLabel([f('clip.mkv')])).toBe('動画');
    expect(getFileTypeLabel([f('screen.avi')])).toBe('動画');
  });

  it('音声ファイル', () => {
    expect(getFileTypeLabel([f('track.mp3')])).toBe('音声');
    expect(getFileTypeLabel([f('bgm.flac'), f('se.wav')])).toBe('音声');
    expect(getFileTypeLabel([f('voice.ogg')])).toBe('音声');
  });

  it('アーカイブファイル', () => {
    expect(getFileTypeLabel([f('comic.cbz')])).toBe('アーカイブ');
    expect(getFileTypeLabel([f('data.zip')])).toBe('アーカイブ');
  });

  it('その他', () => {
    expect(getFileTypeLabel([f('doc.pdf')])).toBe('その他');
    expect(getFileTypeLabel([f('noext')])).toBe('その他');
  });

  it('複数種別が混在する場合は / で結合', () => {
    expect(getFileTypeLabel([f('photo.jpg'), f('movie.mp4')])).toBe('画像 / 動画');
    expect(getFileTypeLabel([f('track.mp3'), f('art.png'), f('data.zip')])).toBe(
      '音声 / 画像 / アーカイブ'
    );
  });

  it('空配列は空文字', () => {
    expect(getFileTypeLabel([])).toBe('');
  });
});

vi.mock('music-metadata', () => ({
  parseBlob: vi.fn()
}));

describe('isAudioFile', () => {
  it.each([
    'track.mp3',
    'audio.flac',
    'sound.wav',
    'vocal.aac',
    'song.wma',
    'track.m4a',
    'audio.opus'
  ])('%s → true', (name) => {
    expect(isAudioFile(name)).toBe(true);
  });

  it.each(['movie.mp4', 'image.jpg', 'archive.zip', 'doc.pdf', 'track.ogg'])(
    '%s → false（ogg は動画扱い）',
    (name) => {
      expect(isAudioFile(name)).toBe(false);
    }
  );
});

describe('extractAudioCover', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('picture がある場合 URL.createObjectURL された URL を返す', async () => {
    const mockUrl = 'blob:mock-cover-url';
    vi.spyOn(URL, 'createObjectURL').mockReturnValue(mockUrl);
    const { parseBlob } = await import('music-metadata');
    vi.mocked(parseBlob).mockResolvedValue({
      common: { picture: [{ data: new Uint8Array([1, 2, 3]), format: 'image/jpeg' }] }
    } as never);

    const file = new File(['audio'], 'track.mp3', { type: 'audio/mpeg' });
    const result = await extractAudioCover(file);
    expect(result).toBe(mockUrl);
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it('picture が空配列の場合 null を返す', async () => {
    const { parseBlob } = await import('music-metadata');
    vi.mocked(parseBlob).mockResolvedValue({ common: { picture: [] } } as never);

    const file = new File(['audio'], 'track.mp3');
    const result = await extractAudioCover(file);
    expect(result).toBeNull();
  });

  it('picture フィールドが undefined の場合 null を返す', async () => {
    const { parseBlob } = await import('music-metadata');
    vi.mocked(parseBlob).mockResolvedValue({ common: {} } as never);

    const file = new File(['audio'], 'track.mp3');
    const result = await extractAudioCover(file);
    expect(result).toBeNull();
  });

  it('parseBlob が例外を投げた場合 null を返す', async () => {
    const { parseBlob } = await import('music-metadata');
    vi.mocked(parseBlob).mockRejectedValue(new Error('parse error'));

    const file = new File(['audio'], 'track.mp3');
    const result = await extractAudioCover(file);
    expect(result).toBeNull();
  });
});

describe('isReadableArchive', () => {
  it.each(['archive.zip', 'comic.cbz'])('%s → true（ブラウザで読める）', (name) => {
    expect(isReadableArchive(name)).toBe(true);
  });

  it.each(['book.cbr', 'archive.rar', 'archive.7z', 'archive.cb7'])(
    '%s → false（読めない）',
    (name) => {
      expect(isReadableArchive(name)).toBe(false);
    }
  );
});

vi.mock('@zip.js/zip.js', () => ({
  // コンストラクタとして呼べるよう class で定義
  ZipReader: vi.fn(),
  BlobReader: class {
    constructor(_blob: Blob) {}
  }
}));

describe('getZipEntryNames', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('zip エントリのファイル名一覧を返す（ディレクトリ除外）', async () => {
    const { ZipReader } = await import('@zip.js/zip.js');
    const mockEntries = [
      { filename: 'image01.jpg', directory: false },
      { filename: 'subdir/', directory: true },
      { filename: 'subdir/image02.png', directory: false }
    ];
    // アロー関数はコンストラクタとして使えないため function キーワードで定義
    vi.mocked(ZipReader).mockImplementation(function () {
      return {
        getEntries: vi.fn().mockResolvedValue(mockEntries),
        close: vi.fn().mockResolvedValue(undefined)
      };
    } as never);

    const file = new File([''], 'comic.cbz');
    const names = await getZipEntryNames(file);
    expect(names).toEqual(['image01.jpg', 'subdir/image02.png']);
  });

  it('ドットファイル（隠しファイル）を除外する', async () => {
    const { ZipReader } = await import('@zip.js/zip.js');
    const mockEntries = [
      { filename: 'image01.jpg', directory: false },
      { filename: '.DS_Store', directory: false },
      { filename: '__MACOSX/._image01.jpg', directory: false }
    ];
    vi.mocked(ZipReader).mockImplementation(function () {
      return {
        getEntries: vi.fn().mockResolvedValue(mockEntries),
        close: vi.fn().mockResolvedValue(undefined)
      };
    } as never);

    const file = new File([''], 'archive.zip');
    const names = await getZipEntryNames(file);
    // .DS_Store と ._image01.jpg（ドット始まり）は除外
    expect(names).toEqual(['image01.jpg']);
  });
});

describe('isPdfFileName', () => {
  it.each(['book.pdf', 'BOOK.PDF', 'Book.Pdf'])('%s → true', (name) => {
    expect(isPdfFileName(name)).toBe(true);
  });

  it.each(['comic.cbz', 'archive.zip', 'image.jpg', 'noext'])('%s → false', (name) => {
    expect(isPdfFileName(name)).toBe(false);
  });
});

describe('isEntryContainerFile', () => {
  it.each(['comic.cbz', 'archive.zip', 'book.cbr'])('%s(アーカイブ) → true', (name) => {
    expect(isEntryContainerFile(name)).toBe(true);
  });

  it.each(['book.pdf', 'BOOK.PDF'])('%s(PDF) → true', (name) => {
    expect(isEntryContainerFile(name)).toBe(true);
  });

  it.each(['image.jpg', 'video.mp4', 'noext'])('%s → false', (name) => {
    expect(isEntryContainerFile(name)).toBe(false);
  });
});

describe('isPreviewableEntry', () => {
  const pdfEntry = (page: number): ZipEntryInfo => ({
    name: `ページ ${page}`,
    size: 0,
    pdfPage: page
  });
  const imgEntry = (name: string): ZipEntryInfo => ({ name, size: 1000 });
  const otherEntry = (name: string): ZipEntryInfo => ({ name, size: 1000 });

  it('pdfPage が設定されているエントリ → true', () => {
    expect(isPreviewableEntry(pdfEntry(1))).toBe(true);
  });

  it('画像エントリ → true', () => {
    expect(isPreviewableEntry(imgEntry('001.jpg'))).toBe(true);
    expect(isPreviewableEntry(imgEntry('art.png'))).toBe(true);
  });

  it('非画像・非 PDF エントリ → false', () => {
    expect(isPreviewableEntry(otherEntry('data.txt'))).toBe(false);
    expect(isPreviewableEntry(otherEntry('info.xml'))).toBe(false);
  });
});

describe('buildPdfEntries', () => {
  it('ページ数分のエントリを生成する', () => {
    const entries = buildPdfEntries(3);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toEqual({ name: 'ページ 1', size: 0, pdfPage: 1 });
    expect(entries[2]).toEqual({ name: 'ページ 3', size: 0, pdfPage: 3 });
  });

  it('0ページの場合は空配列', () => {
    expect(buildPdfEntries(0)).toEqual([]);
  });
});

describe('stripFileExtension', () => {
  it('通常の拡張子を除去する', () => {
    expect(stripFileExtension('a.zip')).toBe('a');
    expect(stripFileExtension('作品.cbz')).toBe('作品');
    expect(stripFileExtension('movie.mp4')).toBe('movie');
  });

  it('最後の拡張子のみ除去する（複合拡張子）', () => {
    expect(stripFileExtension('a.tar.gz')).toBe('a.tar');
  });

  it('拡張子なしはそのまま返す', () => {
    expect(stripFileExtension('noext')).toBe('noext');
  });

  it('先頭ドット（dotfile）はそのまま返す', () => {
    expect(stripFileExtension('.hidden')).toBe('.hidden');
  });

  it('空文字列はそのまま返す', () => {
    expect(stripFileExtension('')).toBe('');
  });
});
