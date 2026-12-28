import { describe, it, expect } from 'vitest';
import { EMPTY_ARTICLE_FORM, type ArticleFormState } from '../articleForm';
import {
  articleFormHeading,
  countPendingRefs,
  hasAnyDraftChanges,
  isDraftDirty,
  summarizeDraftChanges,
  validateDrafts,
  type ArticleDraft
} from './articleDraftSummary';

const form = (over: Partial<ArticleFormState> = {}): ArticleFormState => ({
  ...EMPTY_ARTICLE_FORM,
  ...over
});

const draft = (over: Partial<ArticleDraft> = {}): ArticleDraft => ({
  key: 'k',
  articleId: null,
  origin: 'manual',
  collectedId: null,
  form: form(),
  initial: form(),
  target: 'child',
  summary: { label: '' },
  removed: false,
  ...over
});

const existing = (over: Partial<ArticleDraft> = {}): ArticleDraft =>
  draft({
    articleId: 5,
    form: form({ title: '既存', body: 'b' }),
    initial: form({ title: '既存', body: 'b' }),
    ...over
  });

describe('articleFormHeading', () => {
  it('title があればそれ', () => {
    expect(articleFormHeading(form({ title: ' 題 ', body: '本文' }))).toBe('題');
  });
  it('title が無ければ本文の先頭から Markdown の記号と ta: 参照を落として出す', () => {
    const body = '## 見出し **強調** ![x](ta:page/1) [リンク](https://a.example) ta:page/2 終わり';
    expect(articleFormHeading(form({ body }))).toBe('見出し 強調 リンク 終わり');
  });
  it('長い本文は 40 文字で切る', () => {
    const h = articleFormHeading(form({ body: 'あ'.repeat(100) }));
    expect(h).toBe('あ'.repeat(40) + '…');
  });
  it('何も無ければ無題', () => {
    expect(articleFormHeading(form())).toBe('無題の記事');
  });
});

describe('isDraftDirty', () => {
  it('空の新規は dirty でない', () => {
    expect(isDraftDirty(draft())).toBe(false);
  });
  it('入力のある新規は dirty', () => {
    expect(isDraftDirty(draft({ form: form({ body: 'x' }) }))).toBe(true);
  });
  it('未読み込みの既存は dirty にならない', () => {
    expect(isDraftDirty(existing({ form: null, initial: null }))).toBe(false);
  });
  it('既存は変更で dirty・元に戻せば dirty でない', () => {
    expect(isDraftDirty(existing({ form: form({ title: '既存', body: 'c' }) }))).toBe(true);
    expect(isDraftDirty(existing())).toBe(false);
  });
  it('既存の削除の予約は dirty（未読み込みでも）', () => {
    expect(isDraftDirty(existing({ form: null, initial: null, removed: true }))).toBe(true);
  });
  it('採録由来の新規は触っていなくても保存で作られるので dirty', () => {
    const f = form({ body: '本文' });
    expect(isDraftDirty(draft({ origin: 'collectedPost', form: f, initial: f }))).toBe(true);
  });
  it('hasAnyDraftChanges', () => {
    expect(hasAnyDraftChanges([draft(), existing()])).toBe(false);
    expect(hasAnyDraftChanges([draft(), existing({ removed: true })])).toBe(true);
  });
});

describe('summarizeDraftChanges', () => {
  it('追加 / 更新 / 削除を見出しで数える（空の新規と未変更は含めない）', () => {
    const s = summarizeDraftChanges([
      draft({ key: 'a', form: form({ title: '新記事', body: 'x' }) }),
      draft({ key: 'b' }),
      existing({ key: 'c', form: form({ title: '更新後', body: 'b' }) }),
      existing({
        key: 'd',
        articleId: 6,
        removed: true,
        target: 'child',
        summary: { label: '消す' },
        form: null,
        initial: null
      }),
      existing({ key: 'e', articleId: 7 })
    ]);
    expect(s).toEqual({
      added: ['新記事'],
      updated: ['更新後'],
      removed: ['消す'],
      mainBody: false
    });
  });
  it('本体の下書き（target: main）は記事に数えず、mainBody で表す', () => {
    const s = summarizeDraftChanges([
      draft({ key: 'm', target: 'main', form: form({ body: '本文' }) })
    ]);
    expect(s).toEqual({ added: [], updated: [], removed: [], mainBody: true });
  });
  it('本文を含めない', () => {
    const marker = 'SECRET-BODY-MARKER';
    const body = marker + 'あ'.repeat(5000);
    const s = summarizeDraftChanges([draft({ form: form({ body }) })]);
    expect(JSON.stringify(s)).not.toContain('あ'.repeat(41));
    expect(s.added[0].length).toBeLessThanOrEqual(41);
  });
});

describe('validateDrafts', () => {
  const msgs = (ds: ArticleDraft[]) => validateDrafts(ds).map((i) => i.message);
  it('空の新規は対象外', () => {
    expect(validateDrafts([draft()])).toEqual([]);
  });
  it('タイトルだけは「本文を入力してください」', () => {
    expect(msgs([draft({ form: form({ title: '題' }) })])).toEqual(['本文を入力してください']);
  });
  it('既存の本文を空にしたら同じエラー', () => {
    expect(msgs([existing({ form: form({ title: '既存', body: '  ' }) })])).toEqual([
      '本文を入力してください'
    ]);
  });
  it('20 万文字ちょうどは通り、超えるとエラー', () => {
    expect(validateDrafts([draft({ form: form({ body: 'a'.repeat(200_000) }) })])).toEqual([]);
    expect(msgs([draft({ form: form({ body: 'a'.repeat(200_001) }) })])).toHaveLength(1);
  });
  it('sourceUrl は http(s) のみ・空は可', () => {
    expect(
      validateDrafts([draft({ form: form({ body: 'x', sourceUrl: 'https://a.example/p' }) })])
    ).toEqual([]);
    expect(validateDrafts([draft({ form: form({ body: 'x', sourceUrl: '  ' }) })])).toEqual([]);
    expect(
      msgs([draft({ form: form({ body: 'x', sourceUrl: 'javascript:alert(1)' }) })])
    ).toHaveLength(1);
    expect(msgs([draft({ form: form({ body: 'x', sourceUrl: 'not a url' }) })])).toHaveLength(1);
  });
  it('削除の予約・未読み込み・未変更の既存は検証しない', () => {
    const bad = form({ body: '' });
    expect(
      validateDrafts([
        existing({ form: bad, removed: true }),
        existing({ form: null, initial: null })
      ])
    ).toEqual([]);
  });
});

describe('countPendingRefs', () => {
  it('本文の未確定の参照を数える', () => {
    expect(
      countPendingRefs(
        '![a](ta:pending/s/f/a.png) と [b](ta:pending/s/f/b.zip/e/1.png) ![c](ta:page/1)'
      )
    ).toBe(2);
    expect(countPendingRefs('なし')).toBe(0);
  });
});
