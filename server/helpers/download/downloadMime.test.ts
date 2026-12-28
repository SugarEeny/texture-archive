import { describe, it, expect } from 'vitest';
import { downloadMimeType } from './downloadMime';

describe('downloadMimeType', () => {
  it.each([
    ['content.cbz', 'application/vnd.comicbook+zip'],
    ['archive.zip', 'application/zip'],
    ['book.pdf', 'application/pdf'],
    ['book.epub', 'application/epub+zip'],
    ['novel.txt', 'text/plain; charset=utf-8'],
    ['movie.mp4', 'video/mp4'],
    ['movie.mkv', 'video/x-matroska'],
    ['track.mp3', 'audio/mpeg'],
    ['track.flac', 'audio/flac'],
    ['page.jpg', 'image/jpeg'],
    ['page.png', 'image/png'],
    ['page.webp', 'image/webp']
  ])('%s は %s を返す', (fileName, expected) => {
    expect(downloadMimeType(fileName)).toBe(expected);
  });

  it('大文字の拡張子でも判定する', () => {
    expect(downloadMimeType('CONTENT.CBZ')).toBe('application/vnd.comicbook+zip');
  });

  it('未知の拡張子は octet-stream にする', () => {
    expect(downloadMimeType('unknown.xyz')).toBe('application/octet-stream');
  });

  it('拡張子が無い場合も octet-stream にする', () => {
    expect(downloadMimeType('noext')).toBe('application/octet-stream');
  });
});
