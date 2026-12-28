import { describe, expect, it } from 'vitest';
import { applyArticleMainToPatch } from './applyArticleMainToPatch';

describe('applyArticleMainToPatch', () => {
  it('現在の作品形式が記事以外なら contentTypeId を article にする', () => {
    expect(applyArticleMainToPatch({ articleBody: 'x' }, 'manga')).toEqual({
      articleBody: 'x',
      contentTypeId: 'article'
    });
  });

  it('現在の作品形式が空（未定）でも article にする', () => {
    expect(applyArticleMainToPatch({ articleBody: 'x' }, '').contentTypeId).toBe('article');
  });

  it('現在の作品形式が記事なら patch を触らない（同じ参照）', () => {
    const patch = { articleBody: 'x' };
    expect(applyArticleMainToPatch(patch, 'article')).toBe(patch);
  });

  it('patch が別の作品形式を持っていれば article で上書きする', () => {
    const r = applyArticleMainToPatch({ articleBody: 'x', contentTypeId: 'cg' }, 'article');
    expect(r.contentTypeId).toBe('article');
  });

  it('patch が既に article ならそのまま', () => {
    const patch = { articleBody: 'x', contentTypeId: 'article' };
    expect(applyArticleMainToPatch(patch, 'manga')).toBe(patch);
  });

  it('記事本文を持たない patch は触らない', () => {
    const patch = { title: 't' };
    expect(applyArticleMainToPatch(patch, 'manga')).toBe(patch);
  });

  it('元の patch を書き換えない', () => {
    const patch = { articleBody: 'x' };
    applyArticleMainToPatch(patch, 'manga');
    expect(patch).toEqual({ articleBody: 'x' });
  });
});
