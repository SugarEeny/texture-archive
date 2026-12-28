import { describe, it, expect } from 'vitest';
import { EMPTY_ARTICLE_FORM } from '../articleForm';
import type { ArticleDraft } from './articleDraftSummary';
import { pickCarryoverDrafts } from './carryoverDrafts';

const d = (key: string, over: Partial<ArticleDraft> = {}): ArticleDraft => ({
  key,
  articleId: null,
  origin: 'manual',
  collectedId: null,
  form: { ...EMPTY_ARTICLE_FORM, title: key, body: 'b' },
  initial: EMPTY_ARTICLE_FORM,
  target: 'child',
  summary: { label: key },
  removed: false,
  ...over
});

describe('pickCarryoverDrafts', () => {
  it('手書きの dirty な新規だけを選び、activeKey は null', () => {
    const r = pickCarryoverDrafts([
      d('A'),
      d('P', { origin: 'collectedPost' }),
      d('E', { form: EMPTY_ARTICLE_FORM }),
      d('X', { articleId: 3 })
    ]);
    expect(r).toEqual({ drafts: [expect.objectContaining({ key: 'A' })], activeKey: null });
  });

  it('運ぶものが無ければ undefined', () => {
    expect(pickCarryoverDrafts([])).toBeUndefined();
    expect(pickCarryoverDrafts([d('P', { origin: 'collectedPost' })])).toBeUndefined();
  });

  it('target を持たない古い値は child へ落とす', () => {
    const old = { ...d('A'), target: undefined } as unknown as ArticleDraft;
    expect(pickCarryoverDrafts([old])?.drafts[0].target).toBe('child');
  });

  it('target が付いた下書きはそのまま運ぶ', () => {
    expect(pickCarryoverDrafts([d('A', { target: 'main' })])?.drafts[0].target).toBe('main');
  });
});
