// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ARTICLE_FILE_NAME, findArticleFile } from './articleFile';

describe('findArticleFile', () => {
  it('既定のファイル名は md', () => expect(ARTICLE_FILE_NAME).toBe('article.md'));

  it('fileIndex の小さい順で最初に形式が分かるものを返す', () => {
    const files = [
      { fileIndex: 2, fileName: 'b.md' },
      { fileIndex: 1, fileName: 'a.png' },
      { fileIndex: 0, fileName: 'c.HTML' }
    ];
    expect(findArticleFile(files)).toBe(files[2]);
  });

  it('並びが逆順でも fileIndex で選ぶ', () => {
    const files = [
      { fileIndex: 5, fileName: 'x.md' },
      { fileIndex: 3, fileName: 'y.md' }
    ];
    expect(findArticleFile(files)).toBe(files[1]);
  });

  it('名前 null の行は飛ばす', () => {
    const files = [
      { fileIndex: 0, fileName: null },
      { fileIndex: 1, fileName: 'a.md' }
    ];
    expect(findArticleFile(files)).toBe(files[1]);
  });

  it('無いとき null', () => {
    expect(findArticleFile([])).toBeNull();
    expect(findArticleFile([{ fileIndex: 0, fileName: 'a.png' }])).toBeNull();
  });
});
