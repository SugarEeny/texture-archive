import { describe, it, expect } from 'vitest';
import type { ContentDiff } from '../../hooks/useContentDiff';
import { withArticleDiff } from './withArticleDiff';

const base: ContentDiff = {
  changedFields: [],
  tagsAdded: [],
  tagsRemoved: [],
  creatorsAdded: [],
  creatorsRemoved: [],
  variantsToDelete: [],
  newVariantsCount: 0,
  hasFileChanges: false,
  hasRebuildChanges: false,
  hasThumbnailChanges: false,
  hasSlotLabelChanges: false,
  hasVariantMetaChanges: false,
  hasDestructiveChanges: false,
  hasAnyChanges: false,
  variantDiffs: []
};

describe('withArticleDiff', () => {
  it('記事だけの変更でも hasAnyChanges を true にする', () => {
    expect(withArticleDiff(base, true, null).hasAnyChanges).toBe(true);
  });

  it('作品側の変更はそのまま残り、記事が無ければ変わらない', () => {
    const r = withArticleDiff({ ...base, hasAnyChanges: true, tagsAdded: ['t'] }, false, null);
    expect(r.hasAnyChanges).toBe(true);
    expect(r.tagsAdded).toEqual(['t']);
    expect(withArticleDiff(base, false, null).hasAnyChanges).toBe(false);
  });

  it('要約を載せ、元の diff は書き換えない。本文は含まれない', () => {
    const summary = { added: ['新記事'], updated: [], removed: [], mainBody: false };
    const r = withArticleDiff(base, true, summary);
    expect(r.articleChanges).toBe(summary);
    expect(base.hasAnyChanges).toBe(false);
    expect(JSON.stringify(r)).not.toContain('本文');
  });
});
