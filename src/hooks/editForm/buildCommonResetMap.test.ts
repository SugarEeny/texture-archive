import { describe, it, expect, vi } from 'vitest';
import { buildCommonResetMap } from './buildCommonResetMap';

const initial = {
  title: '初期タイトル',
  score: 3 as number | null,
  contentTypeId: 'manga',
  maturityRatingId: 'all',
  platformId: 5 as number | '',
  externalId: 'AB123456',
  url: 'https://example.com/work',
  description: '初期の紹介文',
  releaseDate: '2024-01-01'
};

const makeSetters = () => ({
  setTitle: vi.fn(),
  setScore: vi.fn(),
  setContentTypeId: vi.fn(),
  setMaturityRatingId: vi.fn(),
  setPlatformId: vi.fn(),
  setExternalId: vi.fn(),
  setUrl: vi.fn(),
  setDescription: vi.fn(),
  setReleaseDate: vi.fn()
});

describe('buildCommonResetMap', () => {
  it('title リセッターが setTitle(initial.title) を呼ぶ', () => {
    const setters = makeSetters();
    const map = buildCommonResetMap(initial, setters);
    map.title();
    expect(setters.setTitle).toHaveBeenCalledWith('初期タイトル');
  });

  it('externalId リセッターが setExternalId(initial.externalId) を呼ぶ', () => {
    const setters = makeSetters();
    buildCommonResetMap(initial, setters).externalId();
    expect(setters.setExternalId).toHaveBeenCalledWith('AB123456');
  });

  it('url リセッターが setUrl(initial.url) を呼ぶ', () => {
    const setters = makeSetters();
    buildCommonResetMap(initial, setters).url();
    expect(setters.setUrl).toHaveBeenCalledWith('https://example.com/work');
  });

  it('score リセッターが setScore(initial.score) を呼ぶ', () => {
    const setters = makeSetters();
    const map = buildCommonResetMap(initial, setters);
    map.score();
    expect(setters.setScore).toHaveBeenCalledWith(3);
  });

  it('contentTypeId リセッターが setContentTypeId(initial.contentTypeId) を呼ぶ', () => {
    const setters = makeSetters();
    const map = buildCommonResetMap(initial, setters);
    map.contentTypeId();
    expect(setters.setContentTypeId).toHaveBeenCalledWith('manga');
  });

  it('maturityRatingId リセッターが setMaturityRatingId(initial.maturityRatingId) を呼ぶ', () => {
    const setters = makeSetters();
    const map = buildCommonResetMap(initial, setters);
    map.maturityRatingId();
    expect(setters.setMaturityRatingId).toHaveBeenCalledWith('all');
  });

  it('platformId リセッターが setPlatformId(initial.platformId) を呼ぶ', () => {
    const setters = makeSetters();
    const map = buildCommonResetMap(initial, setters);
    map.platformId();
    expect(setters.setPlatformId).toHaveBeenCalledWith(5);
  });

  it('releaseDate リセッターが setReleaseDate(initial.releaseDate) を呼ぶ', () => {
    const setters = makeSetters();
    const map = buildCommonResetMap(initial, setters);
    map.releaseDate();
    expect(setters.setReleaseDate).toHaveBeenCalledWith('2024-01-01');
  });

  it('全 BaseModifiableField のキーを持つ', () => {
    const setters = makeSetters();
    const map = buildCommonResetMap(initial, setters);
    const keys = Object.keys(map);
    expect(keys).toContain('title');
    expect(keys).toContain('score');
    expect(keys).toContain('contentTypeId');
    expect(keys).toContain('maturityRatingId');
    expect(keys).toContain('platformId');
    expect(keys).toContain('releaseDate');
    expect(keys).toContain('externalId');
    expect(keys).toContain('url');
    expect(keys).toContain('description');
    expect(keys.length).toBe(9);
  });

  it('description のリセットは初期値で setDescription を呼ぶ', () => {
    const setters = makeSetters();
    buildCommonResetMap(initial, setters).description();
    expect(setters.setDescription).toHaveBeenCalledWith('初期の紹介文');
  });
});
