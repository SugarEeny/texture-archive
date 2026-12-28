import { describe, it, expect } from 'vitest';
import { buildVariantPreviewProps } from './buildVariantPreviewProps';
import type { FileSlot } from '../../utils/fileUtils';
import type { MasterData } from '../../services/api';

function makeMasterData(overrides: Partial<MasterData> = {}): MasterData {
  return {
    contentTypes: [{ id: 'manga', name: '漫画' }],
    archiveTypes: [],
    archiveTypeAssignments: [],
    maturityRatings: [{ id: 'r18', name: 'R18' }],
    creatorTypes: [{ id: 'author', name: '著者' }],
    platforms: [],
    creatorsWithId: [],
    ...overrides
  };
}

function makeSlot(overrides: Partial<FileSlot> = {}): FileSlot {
  return {
    id: 'v1',
    type: 'variant',
    files: [],
    label: 'テストラベル',
    contentTypeId: 'manga',
    maturityRatingId: 'r18',
    score: 4,
    creators: [{ id: null, name: '作者A', roleId: 'author' }],
    tags: [{ id: null, name: 'ファンタジー' }],
    ...overrides
  };
}

describe('buildVariantPreviewProps', () => {
  it('label が title になる', () => {
    expect(
      buildVariantPreviewProps(makeSlot({ label: 'バリアント1' }), makeMasterData()).title
    ).toBe('バリアント1');
  });

  it('label が空の場合は空文字になる', () => {
    expect(buildVariantPreviewProps(makeSlot({ label: '' }), makeMasterData()).title).toBe('');
  });

  it('contentTypeId を contentTypeName に解決する', () => {
    expect(buildVariantPreviewProps(makeSlot(), makeMasterData()).contentTypeName).toBe('漫画');
  });

  it('contentTypeId がそのまま含まれる（サムネイル無し時のプレースホルダー種別判定に使用）', () => {
    expect(
      buildVariantPreviewProps(makeSlot({ contentTypeId: 'video' }), makeMasterData()).contentTypeId
    ).toBe('video');
  });

  it('maturityRatingId を maturityRatingName に解決する', () => {
    expect(buildVariantPreviewProps(makeSlot(), makeMasterData()).maturityRatingName).toBe('R18');
  });

  it('creators の roleId をロール名に解決する', () => {
    expect(buildVariantPreviewProps(makeSlot(), makeMasterData()).creators).toEqual([
      { name: '作者A', role: '著者' }
    ]);
  });

  it('creators が未定義なら空配列', () => {
    expect(
      buildVariantPreviewProps(makeSlot({ creators: undefined }), makeMasterData()).creators
    ).toEqual([]);
  });

  it('tags が変換される', () => {
    expect(buildVariantPreviewProps(makeSlot(), makeMasterData()).tags).toEqual([
      { name: 'ファンタジー' }
    ]);
  });

  it('tags が未定義なら空配列', () => {
    expect(buildVariantPreviewProps(makeSlot({ tags: undefined }), makeMasterData()).tags).toEqual(
      []
    );
  });

  it('score が渡される', () => {
    expect(buildVariantPreviewProps(makeSlot({ score: 3 }), makeMasterData()).score).toBe(3);
  });

  it('score が未定義なら null になる', () => {
    expect(
      buildVariantPreviewProps(makeSlot({ score: undefined }), makeMasterData()).score
    ).toBeNull();
  });

  it('main 専用フィールドは結果に含まれない', () => {
    const result = buildVariantPreviewProps(makeSlot(), makeMasterData());
    expect(result).not.toHaveProperty('seriesName');
    expect(result).not.toHaveProperty('publisherName');
    expect(result).not.toHaveProperty('platformName');
    expect(result).not.toHaveProperty('price');
    expect(result).not.toHaveProperty('currency');
    expect(result).not.toHaveProperty('subscriptionTier');
    expect(result).not.toHaveProperty('addedAt');
  });

  it('masterData が null でもクラッシュしない', () => {
    const result = buildVariantPreviewProps(makeSlot(), null);
    expect(result.contentTypeName).toBeUndefined();
    expect(result.maturityRatingName).toBeUndefined();
    expect(result.creators).toEqual([{ name: '作者A', role: undefined }]);
  });
});
