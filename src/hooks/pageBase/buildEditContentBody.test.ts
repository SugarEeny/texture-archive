import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildEditContentBody } from './buildEditContentBody';

const baseForm = {
  title: '  タイトル  ',
  score: 85,
  contentTypeId: 'manga',
  maturityRatingId: 'all',
  platformId: 1,
  externalId: '',
  url: '',
  description: '',
  releaseDate: '2024-01-01',
  creators: [
    { name: 'クリエイター', roleId: 'author' },
    { name: '', roleId: 'editor' }
  ],
  tags: [{ id: 1, name: 'タグ' }]
};

const baseSlots = {
  existingSlots: [
    {
      kind: 'main',
      contentId: null,
      label: 'ラベル',
      markedForDeletion: false,
      contentTypeId: null,
      maturityRatingId: null,
      creators: [],
      tags: []
    },
    {
      kind: 'existing-variant',
      contentId: 10,
      label: 'バリアント',
      markedForDeletion: false,
      contentTypeId: 'epub',
      maturityRatingId: 'r18',
      creators: [{ name: 'V', roleId: 'author' }],
      tags: []
    },
    {
      kind: 'existing-variant',
      contentId: 11,
      label: '削除済み',
      markedForDeletion: true,
      contentTypeId: null,
      maturityRatingId: null,
      creators: [],
      tags: []
    }
  ]
};

describe('buildEditContentBody', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('日付 + 時刻は releaseDate と releasedAt（端末の TZ → UTC の ISO）に分ける', () => {
    vi.stubEnv('TZ', 'America/New_York');
    const form = { ...baseForm, releaseDate: '2024-01-01 12:00' };
    const body = buildEditContentBody({ form, slots: baseSlots, extraSection: {} });
    expect(body.releaseDate).toBe('2024-01-01');
    expect(body.releasedAt).toBe('2024-01-01T17:00:00.000Z');
  });

  it('日付欄が初期値のままなら releaseDate / releasedAt のキーごと送らない', () => {
    const form = { ...baseForm, releaseDate: '2024-01-01 12:00' };
    const body = buildEditContentBody({
      form,
      slots: baseSlots,
      extraSection: {},
      initialReleaseDate: '2024-01-01 12:00'
    });
    expect(body).not.toHaveProperty('releaseDate');
    expect(body).not.toHaveProperty('releasedAt');
  });

  it('日付欄が初期値から変わったら送る', () => {
    const body = buildEditContentBody({
      form: baseForm,
      slots: baseSlots,
      extraSection: {},
      initialReleaseDate: '2023-12-31'
    });
    expect(body.releaseDate).toBe('2024-01-01');
    expect(body.releasedAt).toBeNull();
  });

  it('日付を消すと両方 null で送る', () => {
    const body = buildEditContentBody({
      form: { ...baseForm, releaseDate: '' },
      slots: baseSlots,
      extraSection: {},
      initialReleaseDate: '2024-01-01'
    });
    expect(body.releaseDate).toBeNull();
    expect(body.releasedAt).toBeNull();
  });

  it('共通フィールドを正しく組み立てる', () => {
    const body = buildEditContentBody({ form: baseForm, slots: baseSlots, extraSection: {} });
    expect(body.title).toBe('タイトル');
    expect(body.score).toBe(85);
    expect(body.contentTypeId).toBe('manga');
    expect(body.maturityRatingId).toBe('all');
    expect(body.platformId).toBe(1);
    expect(body.releaseDate).toBe('2024-01-01');
  });

  it('externalId / url を trim して含む', () => {
    const form = { ...baseForm, externalId: '  AB123456 ', url: ' https://example.com/work ' };
    const body = buildEditContentBody({ form, slots: baseSlots, extraSection: {} });
    expect(body.externalId).toBe('AB123456');
    expect(body.url).toBe('https://example.com/work');
  });

  it('externalId / url が空文字なら null になる', () => {
    const body = buildEditContentBody({ form: baseForm, slots: baseSlots, extraSection: {} });
    expect(body.externalId).toBeNull();
    expect(body.url).toBeNull();
  });

  it('creators は name.trim() && roleId のものだけ含める', () => {
    const body = buildEditContentBody({ form: baseForm, slots: baseSlots, extraSection: {} });
    expect(body.creators).toEqual([{ name: 'クリエイター', roleId: 'author' }]);
  });

  it('tags はそのまま渡す', () => {
    const body = buildEditContentBody({ form: baseForm, slots: baseSlots, extraSection: {} });
    expect(body.tags).toEqual([{ id: 1, name: 'タグ' }]);
  });

  it('label は existingSlots[0].label を使う', () => {
    const body = buildEditContentBody({ form: baseForm, slots: baseSlots, extraSection: {} });
    expect(body.label).toBe('ラベル');
  });

  it('variantLabels: existing-variant で contentId があるものを返す', () => {
    const body = buildEditContentBody({ form: baseForm, slots: baseSlots, extraSection: {} });
    expect(body.variantLabels).toEqual([
      { id: 10, label: 'バリアント' },
      { id: 11, label: '削除済み' }
    ]);
  });

  it('variantUpdates: markedForDeletion でないもののみ', () => {
    const body = buildEditContentBody({ form: baseForm, slots: baseSlots, extraSection: {} });
    expect(body.variantUpdates).toEqual([
      {
        id: 10,
        contentTypeId: 'epub',
        maturityRatingId: 'r18',
        score: null,
        creators: [{ name: 'V', roleId: 'author' }],
        tags: []
      }
    ]);
  });

  it('extraSection が body にマージされる（Purchase 相当）', () => {
    const extraSection = {
      purchase: { publisher: { id: null, name: 'パブリッシャー' }, series: null }
    };
    const body = buildEditContentBody({ form: baseForm, slots: baseSlots, extraSection });
    expect(body.purchase).toEqual({
      publisher: { id: null, name: 'パブリッシャー' },
      series: null
    });
  });

  it('extraSection が body にマージされる（SocialMedia 相当）', () => {
    const extraSection = { socialMedia: { authorName: '作者', seriesName: '' } };
    const body = buildEditContentBody({ form: baseForm, slots: baseSlots, extraSection });
    expect(body.socialMedia).toEqual({ authorName: '作者', seriesName: '' });
  });

  it('platformId が空文字の場合は null になる', () => {
    const form = { ...baseForm, platformId: '' as number | '' };
    const body = buildEditContentBody({ form, slots: baseSlots, extraSection: {} });
    expect(body.platformId).toBeNull();
  });

  // バグ B: バリアントの contentTypeId / maturityRatingId が '' の場合 null に正規化される
  it('variantUpdates: contentTypeId が空文字の場合は null になる', () => {
    const slots = {
      existingSlots: [
        { kind: 'main', contentId: null, label: null, markedForDeletion: false },
        {
          kind: 'existing-variant',
          contentId: 10,
          label: null,
          markedForDeletion: false,
          contentTypeId: '',
          maturityRatingId: 'r18',
          creators: [],
          tags: []
        }
      ]
    };
    const body = buildEditContentBody({ form: baseForm, slots, extraSection: {} });
    const vu = (body.variantUpdates as { id: number; contentTypeId: unknown }[])[0];
    expect(vu.contentTypeId).toBeNull();
  });

  it('variantUpdates: maturityRatingId が空文字の場合は null になる', () => {
    const slots = {
      existingSlots: [
        { kind: 'main', contentId: null, label: null, markedForDeletion: false },
        {
          kind: 'existing-variant',
          contentId: 20,
          label: null,
          markedForDeletion: false,
          contentTypeId: 'manga',
          maturityRatingId: '',
          creators: [],
          tags: []
        }
      ]
    };
    const body = buildEditContentBody({ form: baseForm, slots, extraSection: {} });
    const vu = (body.variantUpdates as { id: number; maturityRatingId: unknown }[])[0];
    expect(vu.maturityRatingId).toBeNull();
  });

  it('description は本文を送り、空（空白のみ）は null', () => {
    const text = buildEditContentBody({
      form: { ...baseForm, description: '## 紹介\n本文' },
      slots: baseSlots,
      extraSection: {}
    });
    expect(text.description).toBe('## 紹介\n本文');
    const blank = buildEditContentBody({
      form: { ...baseForm, description: '  \n' },
      slots: baseSlots,
      extraSection: {}
    });
    expect(blank.description).toBeNull();
  });
});
