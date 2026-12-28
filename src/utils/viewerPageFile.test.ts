import { describe, it, expect } from 'vitest';
import { buildArchiveEntryDownloadUrl, buildContentDownloadUrl } from '../services/api';
import { formatSize } from './fileUtils';
import {
  buildPageDownloadUrl,
  formatPageFileMeta,
  resolvePageFile,
  type ViewerPageCandidateFile
} from './viewerPageFile';

const file = (
  fileIndex: number,
  fileName: string | null,
  fileSize: number | null = null,
  archiveEntries?: ViewerPageCandidateFile['archiveEntries']
): ViewerPageCandidateFile => ({ fileIndex, fileName, fileSize, archiveEntries });

describe('resolvePageFile', () => {
  it('image 作品は fileIndex 順の n 番目のファイルを返す（1 始まり）', () => {
    const files = [file(0, 'a.png', 100), file(1, 'b.psd', 200), file(2, 'c.png', 300)];
    expect(resolvePageFile(files, 'image', 2)).toEqual({
      kind: 'image',
      fileIndex: 1,
      fileName: 'b.psd',
      fileSize: 200,
      entryName: null
    });
  });

  it('files の並び順に依存しない（fileIndex でソートする）', () => {
    const files = [file(2, 'c.png'), file(0, 'a.png'), file(1, 'b.png')];
    expect(resolvePageFile(files, 'image', 1)?.fileName).toBe('a.png');
  });

  it('image 作品で page がファイル数を超えたら null', () => {
    const files = [file(0, 'a.png')];
    expect(resolvePageFile(files, 'image', 2)).toBeNull();
  });

  it('先頭ファイルが .pdf（大文字含む）なら PDF コンテナとして先頭ファイルを返す（page は無視）', () => {
    const files = [file(0, 'book.PDF', 999)];
    expect(resolvePageFile(files, 'image', 5)).toEqual({
      kind: 'pdf',
      fileIndex: 0,
      fileName: 'book.PDF',
      fileSize: 999,
      entryName: null
    });
  });

  it('manga/cg は cbz 1 ファイルに全ページ。archiveEntries が無ければ entryName は null', () => {
    const files = [file(0, 'vol1.cbz', 5000)];
    expect(resolvePageFile(files, 'manga', 3)).toEqual({
      kind: 'cbz',
      fileIndex: 0,
      fileName: 'vol1.cbz',
      fileSize: 5000,
      entryName: null
    });
  });

  it('archiveEntries がページ順に分かれば、その位置のエントリ名を entryName にする', () => {
    const files = [
      file(0, 'vol1.cbz', 5000, [
        { name: '001.png', size: 10 },
        { name: '002.png', size: 20 }
      ])
    ];
    expect(resolvePageFile(files, 'cg', 2)?.entryName).toBe('002.png');
  });

  it('files が空なら null', () => {
    expect(resolvePageFile([], 'image', 1)).toBeNull();
  });
});

describe('buildPageDownloadUrl', () => {
  it('image はファイル全体のダウンロード URL（buildContentDownloadUrl）', () => {
    const result = buildPageDownloadUrl(7, {
      kind: 'image',
      fileIndex: 2,
      fileName: 'p.png',
      fileSize: 1,
      entryName: null
    });
    expect(result).toBe(buildContentDownloadUrl(7, '7:2'));
  });

  it('pdf もファイル全体のダウンロード URL', () => {
    const result = buildPageDownloadUrl(7, {
      kind: 'pdf',
      fileIndex: 0,
      fileName: 'book.pdf',
      fileSize: 1,
      entryName: null
    });
    expect(result).toBe(buildContentDownloadUrl(7, '7:0'));
  });

  it('cbz でエントリ名が分かればエントリ単体のダウンロード URL', () => {
    const result = buildPageDownloadUrl(7, {
      kind: 'cbz',
      fileIndex: 0,
      fileName: 'vol1.cbz',
      fileSize: 1,
      entryName: '003.png'
    });
    expect(result).toBe(buildArchiveEntryDownloadUrl(7, 0, '003.png'));
  });

  it('cbz でエントリ名が分からなければ cbz ファイル全体のダウンロード URL にフォールバックする', () => {
    const result = buildPageDownloadUrl(7, {
      kind: 'cbz',
      fileIndex: 0,
      fileName: 'vol1.cbz',
      fileSize: 1,
      entryName: null
    });
    expect(result).toBe(buildContentDownloadUrl(7, '7:0'));
  });
});

describe('formatPageFileMeta', () => {
  it('幅高さとサイズが両方あれば「W × H · サイズ」', () => {
    expect(formatPageFileMeta(800, 600, 1024 * 1024)).toBe(
      `800 × 600 · ${formatSize(1024 * 1024)}`
    );
  });

  it('幅高さだけなら「W × H」', () => {
    expect(formatPageFileMeta(800, 600, null)).toBe('800 × 600');
  });

  it('サイズだけなら formatSize の結果', () => {
    expect(formatPageFileMeta(null, null, 2048)).toBe(formatSize(2048));
  });

  it('どちらも無ければ null', () => {
    expect(formatPageFileMeta(null, null, null)).toBeNull();
  });
});
