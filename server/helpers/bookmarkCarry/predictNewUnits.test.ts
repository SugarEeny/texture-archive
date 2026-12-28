import { describe, expect, it } from 'vitest';
import { predictNewUnits } from './predictNewUnits';
import type { BookmarkCarrySnapshot } from './snapshotBookmarkCarry';

const img = (filePath: string, fileName: string | null, fileIndex = 0) => ({
  filePath,
  fileName,
  fileIndex,
  entryIndex: null,
  pHash64: 'a',
  pHash256: 'b'
});
const file = (fileIndex: number, fileName: string) => ({ fileIndex, fileName, length: null });

function snap(
  files: BookmarkCarrySnapshot['files'],
  images: BookmarkCarrySnapshot['images'] = []
): Pick<BookmarkCarrySnapshot, 'files' | 'images'> {
  return { files, images };
}
const keys = (u: { filePath: string | null; fileName: string | null }[]) =>
  u.map((x) => (x.fileName !== null ? `${x.filePath}#${x.fileName}` : x.filePath));

describe('predictNewUnits: 通常経路', () => {
  it('漫画で画像だけ上げると content.cbz のエントリ名が新しい名前になる（古いページは残らない）', () => {
    const p = predictNewUnits({
      contentTypeId: 'manga',
      keep: null,
      newFileNames: ['b.png', 'a.png'],
      snapshot: snap([file(0, 'content.cbz')], [img('content.cbz', 'old.png')])
    });
    expect(p.mode).toBe('page');
    expect(keys(p.newUnits)).toEqual(['content.cbz#a.png', 'content.cbz#b.png']);
  });

  it('画像を個別に置く作品（image）は古い画像に足し、同名は上書き', () => {
    const p = predictNewUnits({
      contentTypeId: 'image',
      keep: null,
      newFileNames: ['2.png', '3.png'],
      snapshot: snap(
        [file(0, '1.png'), file(1, '2.png')],
        [img('1.png', null), img('2.png', null, 1)]
      )
    });
    expect(p.mode).toBe('page');
    expect(keys(p.newUnits)).toEqual(['1.png', '2.png', '3.png']);
    expect(p.newFileCount).toBe(3);
  });

  it('動画・小説などページの無い作品はファイル単位で、古いファイルに足す', () => {
    const p = predictNewUnits({
      contentTypeId: 'video',
      keep: null,
      newFileNames: ['a.mp4', 'video.mp4'],
      snapshot: snap([file(0, 'video.mp4')])
    });
    expect(p.mode).toBe('file');
    expect(keys(p.newUnits)).toEqual(['video.mp4', 'a.mp4']);
    expect(p.newFileCount).toBe(2);
  });

  it('PDF 単体はファイル単位', () => {
    const p = predictNewUnits({
      contentTypeId: 'manga',
      keep: null,
      newFileNames: ['x.pdf'],
      snapshot: snap([file(0, 'content.cbz')])
    });
    expect(p.mode).toBe('file');
    expect(keys(p.newUnits)).toEqual(['content.cbz', 'x.pdf']);
  });
});

describe('predictNewUnits: keep 経路', () => {
  it('cbz は残すページと新しいページを数値順に並べ、残したページは keptMap に載る', () => {
    const p = predictNewUnits({
      contentTypeId: 'manga',
      keep: [
        { fileIndex: 0, entryName: 'p001.png' },
        { fileIndex: 0, entryName: 'p003.png' }
      ],
      newFileNames: ['p002.png'],
      snapshot: snap([file(0, 'content.cbz')])
    });
    expect(p.mode).toBe('page');
    expect(keys(p.newUnits)).toEqual([
      'content.cbz#p001.png',
      'content.cbz#p002.png',
      'content.cbz#p003.png'
    ]);
    expect(p.keptMap?.get('e:p003.png')).toBe('e:p003.png');
  });

  it('小説で keep が空なら新しいファイルだけになる', () => {
    const p = predictNewUnits({
      contentTypeId: 'novel',
      keep: [],
      newFileNames: ['new.txt'],
      snapshot: snap([file(0, 'a.txt')])
    });
    expect(p.mode).toBe('file');
    expect(keys(p.newUnits)).toEqual(['new.txt']);
    expect(p.newFileCount).toBe(1);
  });

  it('画像を個別に置く作品の keep は filePath だけの単位になる', () => {
    const p = predictNewUnits({
      contentTypeId: 'image',
      keep: [{ fileIndex: 1, entryName: null }],
      newFileNames: ['9.png'],
      snapshot: snap([file(0, '1.png'), file(1, '2.png')])
    });
    expect(p.mode).toBe('page');
    expect(keys(p.newUnits)).toEqual(['2.png', '9.png']);
  });
});
