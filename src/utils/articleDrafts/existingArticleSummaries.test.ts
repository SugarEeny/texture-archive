import { describe, it, expect } from 'vitest';
import { buildExistingArticleSummaries } from './existingArticleSummaries';

const variants = [
  { id: 21, label: '紹介', contentTypeId: 'article' },
  { id: 22, label: null, contentTypeId: 'article' },
  { id: 23, label: '差分', contentTypeId: 'manga' }
];

describe('buildExistingArticleSummaries', () => {
  it('記事なし: 本体も子も記事でなければ空', () => {
    expect(
      buildExistingArticleSummaries({
        id: 1,
        contentTypeId: 'manga',
        childVariants: [variants[2]]
      })
    ).toEqual([]);
  });

  it('子が記事: 記事の子だけを child で並べる（label が無ければ空）', () => {
    expect(
      buildExistingArticleSummaries({ id: 1, contentTypeId: 'manga', childVariants: variants })
    ).toEqual([
      { articleId: 21, label: '紹介', target: 'child' },
      { articleId: 22, label: '', target: 'child' }
    ]);
  });

  it('本体が記事: 作品自身を main で先頭に足す', () => {
    expect(
      buildExistingArticleSummaries({ id: 1, contentTypeId: 'article', childVariants: variants })
    ).toEqual([
      { articleId: 1, label: '', target: 'main' },
      { articleId: 21, label: '紹介', target: 'child' },
      { articleId: 22, label: '', target: 'child' }
    ]);
  });

  it('childVariants が無くても落ちない', () => {
    expect(buildExistingArticleSummaries({ id: 1, contentTypeId: 'article' })).toEqual([
      { articleId: 1, label: '', target: 'main' }
    ]);
  });
});
