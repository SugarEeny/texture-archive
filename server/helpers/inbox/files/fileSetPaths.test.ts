// @vitest-environment node
import { describe, it, expect } from 'vitest';
import path from 'path';
import { storedFileName, fileSetDir, INBOX_FILES_DIR, MAX_FILES_PER_SET } from './fileSetPaths';

describe('storedFileName', () => {
  it('0 始まりの位置を 1 始まり・4 桁ゼロ埋めの名前にする', () => {
    expect(storedFileName(0, 'png')).toBe('0001.png');
    expect(storedFileName(9, 'jpeg')).toBe('0010.jpeg');
    expect(storedFileName(499, 'txt')).toBe('0500.txt');
  });

  // cbz 化は localeCompare(…, 'ja')（数値比較なし）、ビューアーは numeric 比較で並べる。
  // どちらで並べても宣言した順序に戻ることが、順序をファイル名で運ぶ前提
  it('上限件数まで、ja 比較でも numeric 比較でも位置の順序と一致する', () => {
    const names = Array.from({ length: MAX_FILES_PER_SET }, (_, i) => storedFileName(i, 'png'));
    const shuffled = [...names].reverse();
    const byJa = [...shuffled].sort((a, b) => a.localeCompare(b, 'ja'));
    const byNumeric = [...shuffled].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
    expect(byJa).toEqual(names);
    expect(byNumeric).toEqual(names);
  });

  it('範囲外の位置は受け付けない', () => {
    expect(() => storedFileName(-1, 'png')).toThrow();
    expect(() => storedFileName(MAX_FILES_PER_SET, 'png')).toThrow();
    expect(() => storedFileName(1.5, 'png')).toThrow();
  });
});

describe('fileSetDir', () => {
  it('data/.inbox/files/<setId> を返す', () => {
    expect(fileSetDir('/data', 12)).toBe(path.join('/data', INBOX_FILES_DIR, '12'));
  });

  it('正の整数でない setId は受け付けない（パスを抜けさせない）', () => {
    expect(() => fileSetDir('/data', 0)).toThrow();
    expect(() => fileSetDir('/data', Number('..'))).toThrow();
  });
});
