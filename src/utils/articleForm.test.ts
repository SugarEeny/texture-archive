import { describe, it, expect } from 'vitest';
import {
  articleFormFromInput,
  articleFormFromMeta,
  articleFormToMeta,
  publishedAtToRelease,
  EMPTY_ARTICLE_FORM,
  isArticleFormDirty
} from './articleForm';

const meta = {
  label: '制作ノート',
  url: 'https://example.com/a',
  releaseDate: '2026-03-01T00:00:00.000Z',
  releasedAt: '2026-03-01T12:30:00.000Z'
};

describe('articleForm', () => {
  it('メタ → 欄 → メタで値が保たれる（releasedAt はローカルの分まで）', () => {
    const form = articleFormFromMeta('本文', meta);
    expect(form).toMatchObject({ title: '制作ノート', body: '本文', sourceUrl: meta.url });
    const back = articleFormToMeta(form);
    expect(back.label).toBe('制作ノート');
    expect(back.url).toBe(meta.url);
    expect(back.releasedAt).toBe('2026-03-01T12:30:00.000Z');
    expect(back.releaseDate).toBe(form.publishedAt.slice(0, 10));
  });

  it('releasedAt が無く releaseDate だけなら YYYY-MM-DDT00:00', () => {
    const form = articleFormFromMeta('b', { ...meta, releasedAt: null });
    expect(form.publishedAt).toBe('2026-03-01T00:00');
  });

  it('メタを渡さない（本体の記事）なら本文だけで他は空', () => {
    expect(articleFormFromMeta('本文')).toEqual({ ...EMPTY_ARTICLE_FORM, body: '本文' });
  });

  it('空の欄は null で送る', () => {
    const m = articleFormToMeta({ ...EMPTY_ARTICLE_FORM, title: '  ', body: '本文' });
    expect(m).toEqual({ label: null, url: null, releaseDate: null, releasedAt: null });
  });

  it('publishedAtToRelease: 日付は先頭 10 文字、日時は ISO', () => {
    const r = publishedAtToRelease('2026-03-05T09:15');
    expect(r.releaseDate).toBe('2026-03-05');
    expect(r.releasedAt).toBe(new Date('2026-03-05T09:15').toISOString());
  });

  it('どの欄の変更でも dirty になる', () => {
    const base = articleFormFromMeta('本文', meta);

    expect(isArticleFormDirty(base, { ...base })).toBe(false);
    expect(isArticleFormDirty(base, { ...base, title: '別' })).toBe(true);
    expect(isArticleFormDirty(base, { ...base, body: '別' })).toBe(true);
    expect(isArticleFormDirty(base, { ...base, sourceUrl: '' })).toBe(true);
    expect(isArticleFormDirty(base, { ...base, publishedAt: '' })).toBe(true);
  });
});

describe('articleFormFromInput', () => {
  it('API の入力の形から欄の値へ。null は空文字、公開日時は datetime-local の値', () => {
    expect(
      articleFormFromInput({
        title: null,
        body: '本文',
        sourceUrl: null,
        publishedAt: null
      })
    ).toEqual({
      title: '',
      body: '本文',
      sourceUrl: '',
      publishedAt: ''
    });
    const f = articleFormFromInput({
      title: '題',
      body: 'b',
      sourceUrl: 'https://a.example/',
      publishedAt: '2026-03-05T00:00:00.000Z'
    });
    expect(f).toMatchObject({ title: '題', sourceUrl: 'https://a.example/' });
    expect(f.publishedAt).toMatch(/^2026-03-0[45]T\d\d:\d\d$/);
  });
});
