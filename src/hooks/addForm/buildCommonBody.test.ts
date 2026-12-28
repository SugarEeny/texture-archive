import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildCommonBody } from './buildCommonBody';
import type { FileSlot } from '../../utils/fileUtils';

const noFile: FileSlot = { id: 'main', type: 'main', files: [], label: '', contentTypeId: '' };
const withLabel: FileSlot = {
  id: 'main',
  type: 'main',
  files: [],
  label: 'ch1',
  contentTypeId: ''
};
const mockFile = new File(['x'], 'a.zip');
const withFile: FileSlot = {
  id: 'main',
  type: 'main',
  files: [mockFile],
  label: 'main',
  contentTypeId: ''
};

const baseParams = {
  title: 'テスト',
  score: null as number | null,
  contentTypeId: 'manga',
  maturityRatingId: 'all',
  platformId: 1 as number | '',
  releaseDate: '2024-01-01',
  fileSlots: [withFile],
  creators: [] as { id: number | null; name: string; roleId: string }[],
  tags: [] as { id: number | null; name: string }[],
  platformSection: { purchase: { publisher: { id: null, name: 'CircleA' } } }
};

describe('buildCommonBody', () => {
  it('共通フィールドを正しく含む', () => {
    const body = buildCommonBody(baseParams);
    expect(body.title).toBe('テスト');
    expect(body.score).toBeNull();
    expect(body.contentTypeId).toBe('manga');
    expect(body.maturityRatingId).toBe('all');
    expect(body.platformId).toBe(1);
    expect(body.releaseDate).toBe('2024-01-01');
  });

  it('externalId / url を trim して含む', () => {
    const body = buildCommonBody({
      ...baseParams,
      externalId: '  AB123456  ',
      url: '  https://example.com/work  '
    });
    expect(body.externalId).toBe('AB123456');
    expect(body.url).toBe('https://example.com/work');
  });

  it('externalId / url が空文字・未指定なら null を含む', () => {
    expect(buildCommonBody({ ...baseParams, externalId: '', url: '   ' }).externalId).toBeNull();
    expect(buildCommonBody({ ...baseParams, externalId: '', url: '   ' }).url).toBeNull();
    expect(buildCommonBody(baseParams).externalId).toBeNull();
    expect(buildCommonBody(baseParams).url).toBeNull();
  });

  it('platformSection をマージする', () => {
    const body = buildCommonBody(baseParams);
    expect(body.purchase).toEqual({ publisher: { id: null, name: 'CircleA' } });
  });

  it('空の contentTypeId は null になる', () => {
    const body = buildCommonBody({ ...baseParams, contentTypeId: '' });
    expect(body.contentTypeId).toBeNull();
  });

  it('空の maturityRatingId は null になる', () => {
    const body = buildCommonBody({ ...baseParams, maturityRatingId: '' });
    expect(body.maturityRatingId).toBeNull();
  });

  it('空の platformId は null になる', () => {
    const body = buildCommonBody({ ...baseParams, platformId: '' });
    expect(body.platformId).toBeNull();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('時刻なしの日付は releasedAt が null（00:00 で埋めない）', () => {
    const body = buildCommonBody(baseParams);
    expect(body.releaseDate).toBe('2024-01-01');
    expect(body.releasedAt).toBeNull();
  });

  it('日付 + 時刻は端末の TZ として releasedAt（UTC の ISO）に分ける', () => {
    vi.stubEnv('TZ', 'America/New_York');
    const body = buildCommonBody({ ...baseParams, releaseDate: '2024-01-01 12:00' });
    expect(body.releaseDate).toBe('2024-01-01');
    expect(body.releasedAt).toBe('2024-01-01T17:00:00.000Z');
  });

  it('空の releaseDate は null になる', () => {
    const body = buildCommonBody({ ...baseParams, releaseDate: '' });
    expect(body.releaseDate).toBeNull();
    expect(body.releasedAt).toBeNull();
  });

  it('fileSlots[0].label を label に設定する', () => {
    const body = buildCommonBody({ ...baseParams, fileSlots: [withLabel] });
    expect(body.label).toBe('ch1');
  });

  it('fileSlots が空なら label は null', () => {
    const body = buildCommonBody({ ...baseParams, fileSlots: [] });
    expect(body.label).toBeNull();
  });

  it('label が空文字のスロットなら null', () => {
    const body = buildCommonBody({ ...baseParams, fileSlots: [noFile] });
    expect(body.label).toBeNull();
  });

  it('有効な creators を body に含む', () => {
    const creators = [{ id: null, name: 'Author A', roleId: 'author' }];
    const body = buildCommonBody({ ...baseParams, creators });
    expect(body.creators).toEqual([{ id: null, name: 'Author A', roleId: 'author' }]);
  });

  it('name が空の creator は除外される', () => {
    const creators = [
      { id: null, name: '', roleId: 'author' },
      { id: null, name: 'Valid', roleId: 'author' }
    ];
    const body = buildCommonBody({ ...baseParams, creators });
    expect((body.creators as unknown[]).length).toBe(1);
  });

  it('roleId が空の creator は除外される', () => {
    const creators = [{ id: null, name: 'Author', roleId: '' }];
    const body = buildCommonBody({ ...baseParams, creators });
    expect(body.creators).toBeUndefined();
  });

  it('全 creator が無効なら body に creators キーなし', () => {
    const body = buildCommonBody({ ...baseParams, creators: [] });
    expect(Object.keys(body)).not.toContain('creators');
  });

  it('tags が非空なら body に含む', () => {
    const tags = [{ id: 1, name: 'tag1' }];
    const body = buildCommonBody({ ...baseParams, tags });
    expect(body.tags).toEqual([{ id: 1, name: 'tag1' }]);
  });

  it('tags が空なら body に tags キーなし', () => {
    const body = buildCommonBody({ ...baseParams, tags: [] });
    expect(Object.keys(body)).not.toContain('tags');
  });

  it('creator name を trim する', () => {
    const creators = [{ id: null, name: '  Author  ', roleId: 'author' }];
    const body = buildCommonBody({ ...baseParams, creators });
    expect((body.creators as { name: string }[])[0].name).toBe('Author');
  });

  it('description は本文を送り、空・空白のみ・未指定は null', () => {
    expect(buildCommonBody({ ...baseParams, description: '## 紹介\n本文' }).description).toBe(
      '## 紹介\n本文'
    );
    expect(buildCommonBody({ ...baseParams, description: ' \n' }).description).toBeNull();
    expect(buildCommonBody(baseParams).description).toBeNull();
  });
});
