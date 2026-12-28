import { describe, it, expect } from 'vitest';
import { diffCommonFields } from './diffCommonFields';

const base = {
  title: 'タイトル',
  score: 4 as number | null,
  contentTypeId: 'manga',
  maturityRatingId: 'all',
  platformId: 5 as number | '',
  externalId: 'AB123456',
  url: 'https://example.com/work',
  description: '紹介文',
  releaseDate: '2024-01-01'
};

describe('diffCommonFields', () => {
  it('同一なら空集合を返す', () => {
    expect(diffCommonFields(base, base).size).toBe(0);
  });

  it('title が違えば title を含む', () => {
    const fields = diffCommonFields({ ...base, title: '別タイトル' }, base);
    expect(fields.has('title')).toBe(true);
  });

  it('score が違えば score を含む', () => {
    const fields = diffCommonFields({ ...base, score: 3 }, base);
    expect(fields.has('score')).toBe(true);
  });

  it('externalId が違えば externalId を含む', () => {
    const fields = diffCommonFields({ ...base, externalId: 'RJ999' }, base);
    expect(fields.has('externalId')).toBe(true);
  });

  it('url が違えば url を含む', () => {
    const fields = diffCommonFields({ ...base, url: 'https://example.com/other' }, base);
    expect(fields.has('url')).toBe(true);
  });

  it('contentTypeId が違えば contentTypeId を含む', () => {
    const fields = diffCommonFields({ ...base, contentTypeId: 'novel' }, base);
    expect(fields.has('contentTypeId')).toBe(true);
  });

  it('maturityRatingId が違えば maturityRatingId を含む', () => {
    const fields = diffCommonFields({ ...base, maturityRatingId: 'r18' }, base);
    expect(fields.has('maturityRatingId')).toBe(true);
  });

  it('platformId が違えば platformId を含む', () => {
    const fields = diffCommonFields({ ...base, platformId: 6 }, base);
    expect(fields.has('platformId')).toBe(true);
  });

  it('releaseDate が違えば releaseDate を含む', () => {
    const fields = diffCommonFields({ ...base, releaseDate: '2025-01-01' }, base);
    expect(fields.has('releaseDate')).toBe(true);
  });

  it('複数フィールドが違えば複数含む', () => {
    const fields = diffCommonFields({ ...base, title: '別', score: null }, base);
    expect(fields.has('title')).toBe(true);
    expect(fields.has('score')).toBe(true);
    expect(fields.size).toBe(2);
  });

  it('score null → null は変更なし', () => {
    const fields = diffCommonFields({ ...base, score: null }, { ...base, score: null });
    expect(fields.has('score')).toBe(false);
  });

  it('description が違えば description を含む', () => {
    expect(diffCommonFields({ ...base, description: '別の紹介文' }, base)).toEqual(
      new Set(['description'])
    );
  });
});
