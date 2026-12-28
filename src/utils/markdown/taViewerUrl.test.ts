import { describe, it, expect } from 'vitest';
import { taViewerUrl } from './taViewerUrl';
import { parseTaRef } from './taRef';
import type { TaResolveContext } from './resolveTaRef';

const f = (fileIndex: number, fileName: string) => ({ fileIndex, fileName });
const ctx: TaResolveContext = {
  mainContentId: 1,
  members: [
    { id: 1, contentTypeId: 'manga', totalPages: 10, files: [f(0, 'a.cbz')] },
    { id: 2, contentTypeId: 'video', totalPages: 0, files: [f(0, 'a.mp4'), f(1, 'b.mp4')] },
    { id: 3, contentTypeId: 'voice', totalPages: 0, files: [f(0, 'a.mp3'), f(2, 'c.mp3')] },
    { id: 4, contentTypeId: 'novel', totalPages: 0, files: [f(0, 'cover.jpg'), f(1, 'b.epub')] },
    { id: 5, contentTypeId: 'files', totalPages: 0, files: [f(0, 'a.zip')] },
    { id: 6, contentTypeId: 'game', totalPages: 0, files: [f(0, 'a.zip')] }
  ],
  pageUrl: () => ''
};
const url = (s: string) => {
  const ref = parseTaRef(s);
  if (!ref) throw new Error(`parse: ${s}`);
  return taViewerUrl(ref, ctx);
};

describe('taViewerUrl', () => {
  it('ページ参照は 1 始まりの ?page=N', () => {
    expect(url('ta:page/3')).toBe('/contents/1/view?page=3');
    expect(url('ta:page/10')).toBe('/contents/1/view?page=10');
  });
  it('範囲外のページは null', () => {
    expect(taViewerUrl({ kind: 'page', page: 0 }, ctx)).toBeNull();
    expect(url('ta:page/11')).toBeNull();
  });
  it('video / voice のファイル参照は ?file=N', () => {
    expect(url('ta:content/2/file/1')).toBe('/contents/2/view?file=1');
    expect(url('ta:content/3/file/2')).toBe('/contents/3/view?file=2');
  });
  it('実在しないファイル・家族外の ID は null', () => {
    expect(url('ta:content/2/file/9')).toBeNull();
    expect(url('ta:content/99/file/0')).toBeNull();
    expect(url('ta:content/99/page/1')).toBeNull();
  });
  it('novel は文章ビューアーが開く 1 本だけ URL になる', () => {
    expect(url('ta:content/4/file/1')).toBe('/contents/4/view');
    expect(url('ta:content/4/file/0')).toBeNull();
  });
  it('files / game は null（ダウンロードのまま）', () => {
    expect(url('ta:content/5/file/0')).toBeNull();
    expect(url('ta:content/6/file/0')).toBeNull();
  });
  it('短い形の ta:file/N は本体を指す（本体が manga なら file 参照は URL にならない）', () => {
    expect(url('ta:file/0')).toBeNull();
  });
});
