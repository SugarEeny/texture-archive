import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EMPTY_ARTICLE_FORM, type ArticleFormState } from '../../utils/articleForm';
import type { ArticleDraft } from '../../utils/articleDrafts/articleDraftSummary';

const calls: string[] = [];
const mocks = vi.hoisted(() => ({
  deleteArticleVariant: vi.fn(),
  saveArticleBody: vi.fn(),
  updateArticleMeta: vi.fn(),
  createArticleVariant: vi.fn()
}));
vi.mock('../api', () => ({ api: mocks }));

import { saveArticleDrafts } from './saveArticleDrafts';

const form = (over: Partial<ArticleFormState> = {}): ArticleFormState => ({
  ...EMPTY_ARTICLE_FORM,
  ...over
});
const fresh = (key: string, over: Partial<ArticleDraft> = {}): ArticleDraft => ({
  key,
  articleId: null,
  origin: 'manual',
  collectedId: null,
  form: form({ title: key, body: `本文${key}` }),
  initial: EMPTY_ARTICLE_FORM,
  target: 'child',
  summary: { label: key },
  removed: false,
  ...over
});
const existing = (key: string, id: number, over: Partial<ArticleDraft> = {}): ArticleDraft => ({
  key,
  articleId: id,
  origin: 'manual',
  collectedId: null,
  form: form({ title: key, body: 'b' }),
  initial: form({ title: key, body: 'b' }),
  target: 'child',
  summary: { label: key },
  removed: false,
  ...over
});

beforeEach(() => {
  calls.length = 0;
  let next = 100;
  mocks.deleteArticleVariant.mockReset().mockImplementation(async (id) => {
    calls.push(`del:${id}`);
  });
  mocks.saveArticleBody.mockReset().mockImplementation(async (id) => {
    calls.push(`body:${id}`);
  });
  mocks.updateArticleMeta.mockReset().mockImplementation(async (id) => {
    calls.push(`meta:${id}`);
  });
  mocks.createArticleVariant.mockReset().mockImplementation(async (_p, input) => {
    calls.push(`new:${input.label ?? ''}`);
    return { id: (next += 1) };
  });
});

const main = (key: string, over: Partial<ArticleDraft> = {}): ArticleDraft =>
  existing(key, 1, {
    target: 'main',
    form: form({ body: '本体の本文' }),
    initial: form({ body: '本体' }),
    ...over
  });

describe('saveArticleDrafts - 採録由来の本体', () => {
  it('collectedId を本文の保存に載せる。本文が initial と同じでも保存する', async () => {
    const f = form({ body: '採録の本文' });
    await saveArticleDrafts(7, [
      main('m', { articleId: null, origin: 'collectedPost', collectedId: 12, form: f, initial: f })
    ]);
    expect(mocks.saveArticleBody).toHaveBeenCalledWith(7, '採録の本文', 12);
  });
});

describe('saveArticleDrafts', () => {
  it('削除 → 更新 → 本体 → 作成の順に直列で送る', async () => {
    await saveArticleDrafts(1, [
      fresh('n1'),
      existing('u1', 2, { form: form({ title: 'u1', body: 'c' }) }),
      main('m'),
      existing('d1', 3, { removed: true }),
      fresh('n2')
    ]);
    expect(calls).toEqual(['del:3', 'body:2', 'body:1', 'new:n1', 'new:n2']);
  });

  it('子の更新: 本文だけ変えたら本文だけ・メタだけ変えたらメタだけ・両方なら両方', async () => {
    await saveArticleDrafts(1, [
      existing('a', 2, { form: form({ title: 'a', body: 'c' }) }),
      existing('b', 3, { form: form({ title: 'B', body: 'b' }) }),
      existing('c', 4, { form: form({ title: 'C', body: 'c' }) })
    ]);
    expect(calls).toEqual(['body:2', 'meta:3', 'body:4', 'meta:4']);
  });

  it('メタは変わった欄だけ送る（公開日時は日付と日時を組で）', async () => {
    await saveArticleDrafts(1, [
      existing('a', 2, { form: form({ title: 'a2', body: 'b' }) }),
      existing('b', 3, { form: form({ title: 'b', body: 'b', publishedAt: '2026-03-05T10:02' }) }),
      existing('c', 4, {
        form: form({ title: 'c', body: 'b', sourceUrl: '' }),
        initial: form({ title: 'c', body: 'b', sourceUrl: 'https://a.example/' })
      })
    ]);
    expect(mocks.updateArticleMeta.mock.calls[0]).toEqual([2, { label: 'a2' }]);
    expect(mocks.updateArticleMeta.mock.calls[1]).toEqual([
      3,
      {
        releaseDate: '2026-03-05',
        releasedAt: new Date('2026-03-05T10:02').toISOString()
      }
    ]);
    expect(mocks.updateArticleMeta.mock.calls[2]).toEqual([4, { url: null }]);
  });

  it('本体は本文だけ送り、メタは送らない。結果の articleId は作品自身', async () => {
    const m = main('m', {
      form: form({ title: '無視', body: '新', sourceUrl: 'https://a.example/' })
    });
    const { results } = await saveArticleDrafts(7, [m]);
    expect(mocks.saveArticleBody).toHaveBeenCalledWith(7, '新');
    expect(mocks.updateArticleMeta).not.toHaveBeenCalled();
    expect(results).toEqual([{ key: 'm', outcome: 'saved', articleId: 7, form: m.form }]);
  });

  it('本体の本文を空にした保存も送る（dirty である）', async () => {
    await saveArticleDrafts(7, [main('m', { form: form({ body: '' }) })]);
    expect(mocks.saveArticleBody).toHaveBeenCalledWith(7, '');
  });

  it('本体は削除の対象にならない', async () => {
    await saveArticleDrafts(7, [main('m', { removed: true })]);
    expect(calls).toEqual([]);
  });

  it('結果は reducer の saved にそのまま渡せる形で、保存時点の form を載せる', async () => {
    const u = existing('u1', 2, { form: form({ title: 'u1', body: 'c' }) });
    const { results, failures } = await saveArticleDrafts(1, [
      u,
      existing('d1', 3, { removed: true }),
      fresh('n1')
    ]);
    expect(failures).toEqual([]);
    expect(results).toEqual([
      { key: 'd1', outcome: 'deleted' },
      { key: 'u1', outcome: 'saved', articleId: 2, form: u.form },
      { key: 'n1', outcome: 'saved', articleId: 101, form: form({ title: 'n1', body: '本文n1' }) }
    ]);
  });

  it('未読み込み・未変更・空の新規は送らない', async () => {
    const r = await saveArticleDrafts(1, [
      existing('a', 1, { form: null, initial: null }),
      existing('b', 2),
      main('m', { form: form({ body: '本体' }) }),
      fresh('c', { form: form() })
    ]);
    expect(calls).toEqual([]);
    expect(r).toEqual({ results: [], failures: [] });
  });

  it('途中で失敗しても残りを続け、失敗は見出しとサーバーの文言で返す（例外は投げない）', async () => {
    mocks.saveArticleBody.mockRejectedValueOnce(new Error('body は必須です'));
    const r = await saveArticleDrafts(1, [
      existing('u1', 2, { form: form({ title: 'u1', body: 'c' }) }),
      existing('u2', 3, { form: form({ title: 'u2', body: 'c' }) }),
      fresh('n1')
    ]);
    expect(r.failures).toEqual([{ key: 'u1', heading: 'u1', message: 'body は必須です' }]);
    expect(r.results.map((x) => x.key)).toEqual(['u2', 'n1']);
  });

  it('本文が通ってもメタが失敗したら、その 1 件は失敗として残る', async () => {
    mocks.updateArticleMeta.mockRejectedValueOnce(new Error('NG'));
    const r = await saveArticleDrafts(1, [
      existing('u1', 2, { form: form({ title: 'X', body: 'c' }) })
    ]);
    expect(calls).toEqual(['body:2']);
    expect(r.failures).toHaveLength(1);
    expect(r.results).toEqual([]);
  });

  it('Error 以外の失敗は汎用文言', async () => {
    mocks.createArticleVariant.mockRejectedValueOnce('boom');
    const r = await saveArticleDrafts(1, [fresh('n1')]);
    expect(r.failures[0].message).toBe('記事を保存できませんでした');
  });

  it('作成は親の ID・本文・label を渡し、空の欄は送らない', async () => {
    await saveArticleDrafts(7, [fresh('n1', { form: form({ body: 'b', title: 'T' }) })]);
    expect(mocks.createArticleVariant).toHaveBeenCalledWith(7, { body: 'b', label: 'T' });
  });

  it('collectedId があれば作成に付ける。既存の更新には付けない', async () => {
    await saveArticleDrafts(7, [
      fresh('n1', { origin: 'collectedPost', collectedId: 9 }),
      existing('u1', 2, { collectedId: 9, form: form({ title: 'u1', body: 'c' }) })
    ]);
    expect(mocks.createArticleVariant.mock.calls[0][0]).toBe(7);
    expect(mocks.createArticleVariant.mock.calls[0][1]).toHaveProperty('collectedId', 9);
    expect(mocks.updateArticleMeta.mock.calls[0]?.[1] ?? {}).not.toHaveProperty('collectedId');
  });

  it('採録の公開日時は欄を変えていなければ秒まで送り、変えたら欄の値を送る', async () => {
    const iso = '2026-03-05T01:02:03.456Z';
    const f = form({ body: '採録', publishedAt: '2026-03-05T10:02' });
    const exactPublishedAt = { form: f.publishedAt, iso };
    await saveArticleDrafts(1, [
      fresh('a', { origin: 'collectedPost', form: f, initial: f, exactPublishedAt }),
      fresh('b', {
        origin: 'collectedPost',
        form: { ...f, publishedAt: '2026-03-06T10:02' },
        initial: f,
        exactPublishedAt
      })
    ]);
    expect(mocks.createArticleVariant.mock.calls[0][1]).toMatchObject({
      releaseDate: '2026-03-05',
      releasedAt: iso
    });
    expect(mocks.createArticleVariant.mock.calls[1][1].releasedAt).not.toBe(iso);
  });

  it('採録由来の新規は触っていなくても送る', async () => {
    const f = form({ body: '採録' });
    await saveArticleDrafts(1, [
      fresh('p', { origin: 'collectedPost', collectedId: 3, form: f, initial: f })
    ]);
    expect(calls).toEqual(['new:']);
  });
});
