import { describe, expect, it } from 'vitest';
import type { ArticleRefRow } from '../../../utils/collected/articleRefFate';
import { buildArticleDropView } from './buildArticleDropView';

function row(over: Partial<ArticleRefRow> = {}): ArticleRefRow {
  return {
    kind: 'images',
    fileCount: 5,
    checked: true,
    isMain: true,
    status: 'ready',
    setId: 7,
    variantNumber: null,
    ...over
  };
}
const refs = [
  { kind: 'images', position: 1 },
  { kind: 'images', position: 2 }
] as const;

describe('buildArticleDropView', () => {
  it('繋がる行は注記だけ、警告は無い', () => {
    const v = buildArticleDropView(refs, [row()], true);
    expect(v.rowInfo[7]).toEqual({ note: '記事の画像 2 件が繋がります', dropped: false });
    expect(v.items).toEqual([]);
    expect(v.skipped).toBe(false);
  });

  it('OFF の行は警告 + 警告枠 + 「入れると、」', () => {
    const v = buildArticleDropView(refs, [row({ checked: false, isMain: false })], true);
    expect(v.rowInfo[7]).toEqual({ note: '入れると、記事の画像 2 件が繋がります', dropped: true });
    expect(v.items).toEqual([
      { kind: 'images', setId: 7, text: 'うち画像 2 件は取り込まれません（画像の束が OFF）' }
    ]);
  });

  it('受信中は注記なしで警告枠と警告だけ', () => {
    const v = buildArticleDropView(
      refs,
      [row({ status: 'receiving', checked: false, isMain: false })],
      true
    );
    expect(v.rowInfo[7]).toEqual({ note: null, dropped: true });
    expect(v.items[0].text).toContain('画像の束は受信中');
  });

  it('記事本文を取り込まないときは skipped だけ', () => {
    const v = buildArticleDropView(refs, [row({ checked: false, isMain: false })], false);
    expect(v).toMatchObject({ skipped: true, items: [], rowInfo: {} });
  });

  it('参照が無ければ何も出さない（skipped も立てない）', () => {
    expect(buildArticleDropView([], [row()], false)).toMatchObject({
      skipped: false,
      items: [],
      rowInfo: {}
    });
  });
});
