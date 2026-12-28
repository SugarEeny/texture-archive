import { describe, it, expect } from 'vitest';
import { ARTICLE_BODY_MAX } from '../../helpers/contentArticle/articleLimits';
import { contentUpdateSchema, normalizeDescription } from './updateSchema';

describe('contentUpdateSchema', () => {
  it('空オブジェクト → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it('title のみ → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({ title: '新タイトル' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.title).toBe('新タイトル');
  });

  it('contentTypeId に null → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({ contentTypeId: null });
    expect(result.success).toBe(true);
  });

  it('description: 文字列 / null / 未指定を通し、上限超過は弾く', () => {
    expect(contentUpdateSchema.safeParse({ description: '本文' }).success).toBe(true);
    expect(contentUpdateSchema.safeParse({ description: null }).success).toBe(true);
    expect(contentUpdateSchema.safeParse({}).success).toBe(true);
    expect(contentUpdateSchema.safeParse({ description: 1 }).success).toBe(false);
    expect(
      contentUpdateSchema.safeParse({ description: 'a'.repeat(ARTICLE_BODY_MAX) }).success
    ).toBe(true);
    expect(
      contentUpdateSchema.safeParse({ description: 'a'.repeat(ARTICLE_BODY_MAX + 1) }).success
    ).toBe(false);
  });

  it('normalizeDescription: 空・空白のみは null、未指定は undefined', () => {
    expect(normalizeDescription('')).toBeNull();
    expect(normalizeDescription('  \n')).toBeNull();
    expect(normalizeDescription(null)).toBeNull();
    expect(normalizeDescription(undefined)).toBeUndefined();
    expect(normalizeDescription(' 本文 ')).toBe(' 本文 ');
  });

  it('label に null → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({ label: null });
    expect(result.success).toBe(true);
  });

  it('externalId / url → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({
      externalId: 'AB123456',
      url: 'https://example.com/work/AB123456'
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.externalId).toBe('AB123456');
      expect(result.data.url).toBe('https://example.com/work/AB123456');
    }
  });

  it('externalId / url に null → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({ externalId: null, url: null });
    expect(result.success).toBe(true);
  });

  it('readingDirection は rtl / ltr / null を受け付ける', () => {
    for (const value of ['rtl', 'ltr', null]) {
      const result = contentUpdateSchema.safeParse({ readingDirection: value });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.readingDirection).toBe(value);
    }
  });

  it('readingDirection に語彙外の値 → 失敗（ttb は読み方であって綴じ方ではない）', () => {
    expect(contentUpdateSchema.safeParse({ readingDirection: 'ttb' }).success).toBe(false);
    expect(contentUpdateSchema.safeParse({ readingDirection: '' }).success).toBe(false);
  });

  it('variantLabels → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({
      variantLabels: [{ id: 1, label: 'ep1' }]
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.variantLabels?.[0].label).toBe('ep1');
  });

  it('variantLabels label に null → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({
      variantLabels: [{ id: 1, label: null }]
    });
    expect(result.success).toBe(true);
  });

  it('purchase.author だけ → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({ purchase: { author: { id: 3 } } });
    expect(result.success).toBe(true);
  });

  it('purchase に publisher と author の両方 → 弾く', () => {
    const result = contentUpdateSchema.safeParse({
      purchase: { publisher: { name: 'P' }, author: { id: 3 } }
    });
    expect(result.success).toBe(false);
  });

  it('purchase.publisher → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({
      purchase: { publisher: { id: null, name: 'PUB' } }
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.purchase?.publisher?.name).toBe('PUB');
  });

  it('purchase.series null → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({
      purchase: { series: null }
    });
    expect(result.success).toBe(true);
  });

  it('subscription.authorName → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({
      subscription: { authorName: '作者' }
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.subscription?.authorName).toBe('作者');
  });

  it('subscription.planId → 正常パース（プランの付け替え）', () => {
    const result = contentUpdateSchema.safeParse({
      subscription: { planId: 12 }
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.subscription?.planId).toBe(12);
  });

  it('subscription.planId は null も受ける（プランを外す）', () => {
    const result = contentUpdateSchema.safeParse({
      subscription: { planId: null }
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.subscription?.planId).toBeNull();
  });

  it('socialMedia.seriesName → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({
      socialMedia: { seriesName: 'シリーズ' }
    });
    expect(result.success).toBe(true);
  });

  it('creators + creatorMode → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({
      creators: [{ id: 1, name: '作者', roleId: 'author' }],
      creatorMode: 'overwrite'
    });
    expect(result.success).toBe(true);
  });

  it('tags + tagMode → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({
      tags: [{ id: 2, name: 'タグ' }],
      tagMode: 'overwrite'
    });
    expect(result.success).toBe(true);
  });

  // 書き込み側は overwrite しか実装しておらず、append は黙って何も起きなかった。
  // 受けない方に倒して、送り手が気付けるようにする
  it('append は受け付けない（silent no-op を作らない）', () => {
    expect(contentUpdateSchema.safeParse({ tags: [], tagMode: 'append' }).success).toBe(false);
    expect(contentUpdateSchema.safeParse({ creators: [], creatorMode: 'append' }).success).toBe(
      false
    );
  });

  it('variantUpdates → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({
      variantUpdates: [{ id: 5, contentTypeId: 'manga', creators: [{ name: '作者' }] }]
    });
    expect(result.success).toBe(true);
  });

  it('不明フィールドは strip される', () => {
    const result = contentUpdateSchema.safeParse({ unknownField: 'x' });
    expect(result.success).toBe(true);
    if (result.success)
      expect((result.data as Record<string, unknown>).unknownField).toBeUndefined();
  });

  it('creatorMode に不正値 → エラー', () => {
    const result = contentUpdateSchema.safeParse({ creatorMode: 'invalid' });
    expect(result.success).toBe(false);
  });

  it('score に null → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({ score: null });
    expect(result.success).toBe(true);
  });

  // バグ A: 新規名入力クリエイター・タグは id: null で送られてくる → 許容されるべき
  it('creators に id: null → 正常パース（新規名入力クリエイター）', () => {
    const result = contentUpdateSchema.safeParse({
      creators: [{ id: null, name: '新人作者', roleId: 'author' }],
      creatorMode: 'overwrite'
    });
    expect(result.success).toBe(true);
  });

  it('tags に id: null → 正常パース（新規名入力タグ）', () => {
    const result = contentUpdateSchema.safeParse({
      tags: [{ id: null, name: '新規タグ' }],
      tagMode: 'overwrite'
    });
    expect(result.success).toBe(true);
  });

  it('variantUpdates.creators に id: null → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({
      variantUpdates: [{ id: 10, creators: [{ id: null, name: '新人', roleId: 'author' }] }]
    });
    expect(result.success).toBe(true);
  });

  it('variantUpdates.tags に id: null → 正常パース', () => {
    const result = contentUpdateSchema.safeParse({
      variantUpdates: [{ id: 10, tags: [{ id: null, name: '新タグ' }] }]
    });
    expect(result.success).toBe(true);
  });
});
