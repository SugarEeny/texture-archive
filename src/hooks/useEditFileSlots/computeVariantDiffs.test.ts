import { describe, it, expect } from 'vitest';
import { computeVariantDiffs } from './computeVariantDiffs';
import { buildInitialExistingSlots } from './existingSlotHelpers';
import type { ExistingEditSlot, NewEditVariantSlot } from './types';

function makeVariant(id: number, overrides: Partial<ExistingEditSlot> = {}): ExistingEditSlot {
  return {
    kind: 'existing-variant',
    id: `variant_${id}`,
    contentId: id,
    label: `バリアント${id}`,
    files: [],
    markedForDeletion: false,
    contentTypeId: 'manga',
    maturityRatingId: 'all',
    creators: [{ id: 1, name: '作者A', roleId: 'author' }],
    tags: [{ id: 1, name: 'タグA' }],
    ...overrides
  };
}

const baseMain: ExistingEditSlot = {
  kind: 'existing-main',
  id: 'main',
  label: null,
  files: [],
  markedForDeletion: false
};

describe('computeVariantDiffs', () => {
  it('変更なし → 空配列', () => {
    const slot = makeVariant(1);
    const result = computeVariantDiffs({
      initialSlots: [baseMain, slot],
      existingSlots: [baseMain, slot],
      newFilesPerSlot: {},
      newVariantSlots: []
    });
    expect(result).toHaveLength(0);
  });

  it('ファイル追加 → fileAddedCount に反映', () => {
    const slot = makeVariant(1);
    const result = computeVariantDiffs({
      initialSlots: [baseMain, slot],
      existingSlots: [baseMain, slot],
      newFilesPerSlot: { variant_1: [new File([''], 'a.zip')] },
      newVariantSlots: []
    });
    expect(result).toHaveLength(1);
    expect(result[0].fileAddedCount).toBe(1);
    expect(result[0].key).toBe('variant_1');
    expect(result[0].label).toBe('バリアント1');
    expect(result[0].isNew).toBe(false);
  });

  it('contentTypeId 変更 → contentTypeChanged: true', () => {
    const init = makeVariant(1, { contentTypeId: 'manga' });
    const curr = makeVariant(1, { contentTypeId: 'cg' });
    const result = computeVariantDiffs({
      initialSlots: [baseMain, init],
      existingSlots: [baseMain, curr],
      newFilesPerSlot: {},
      newVariantSlots: []
    });
    expect(result).toHaveLength(1);
    expect(result[0].contentTypeChanged).toBe(true);
  });

  it('maturityRatingId 変更 → maturityChanged: true', () => {
    const init = makeVariant(1, { maturityRatingId: 'all' });
    const curr = makeVariant(1, { maturityRatingId: 'r18' });
    const result = computeVariantDiffs({
      initialSlots: [baseMain, init],
      existingSlots: [baseMain, curr],
      newFilesPerSlot: {},
      newVariantSlots: []
    });
    expect(result[0].maturityChanged).toBe(true);
  });

  it('クリエイター追加 → creatorsAdded に名前', () => {
    const init = makeVariant(1, { creators: [] });
    const curr = makeVariant(1, { creators: [{ id: null, name: '作者B', roleId: 'author' }] });
    const result = computeVariantDiffs({
      initialSlots: [baseMain, init],
      existingSlots: [baseMain, curr],
      newFilesPerSlot: {},
      newVariantSlots: []
    });
    expect(result[0].creatorsAdded).toEqual([{ id: null, name: '作者B' }]);
    expect(result[0].creatorsRemoved).toHaveLength(0);
  });

  it('クリエイター削除 → creatorsRemoved に名前', () => {
    const init = makeVariant(1, { creators: [{ id: 1, name: '作者A', roleId: 'author' }] });
    const curr = makeVariant(1, { creators: [] });
    const result = computeVariantDiffs({
      initialSlots: [baseMain, init],
      existingSlots: [baseMain, curr],
      newFilesPerSlot: {},
      newVariantSlots: []
    });
    expect(result[0].creatorsRemoved).toEqual([{ id: 1, name: '作者A' }]);
  });

  it('タグ追加 → tagsAdded に名前', () => {
    const init = makeVariant(1, { tags: [] });
    const curr = makeVariant(1, { tags: [{ id: null, name: '新タグ' }] });
    const result = computeVariantDiffs({
      initialSlots: [baseMain, init],
      existingSlots: [baseMain, curr],
      newFilesPerSlot: {},
      newVariantSlots: []
    });
    expect(result[0].tagsAdded).toContain('新タグ');
  });

  it('タグ削除 → tagsRemoved に名前', () => {
    const init = makeVariant(1, { tags: [{ id: 1, name: 'タグA' }] });
    const curr = makeVariant(1, { tags: [] });
    const result = computeVariantDiffs({
      initialSlots: [baseMain, init],
      existingSlots: [baseMain, curr],
      newFilesPerSlot: {},
      newVariantSlots: []
    });
    expect(result[0].tagsRemoved).toContain('タグA');
  });

  it('削除マーク付きバリアントは除外', () => {
    const slot = makeVariant(1, { markedForDeletion: true });
    const result = computeVariantDiffs({
      initialSlots: [baseMain, slot],
      existingSlots: [baseMain, slot],
      newFilesPerSlot: { variant_1: [new File([''], 'a.zip')] },
      newVariantSlots: []
    });
    expect(result).toHaveLength(0);
  });

  it('score 変更 → scoreChanged: true', () => {
    const init = makeVariant(1, { score: null });
    const curr = makeVariant(1, { score: 4 });
    const result = computeVariantDiffs({
      initialSlots: [baseMain, init],
      existingSlots: [baseMain, curr],
      newFilesPerSlot: {},
      newVariantSlots: []
    });
    expect(result).toHaveLength(1);
    expect(result[0].scoreChanged).toBe(true);
  });

  it('score 変更なし → scoreChanged: false', () => {
    const init = makeVariant(1, { score: 3 });
    const curr = makeVariant(1, { score: 3 });
    const result = computeVariantDiffs({
      initialSlots: [baseMain, init],
      existingSlots: [baseMain, curr],
      newFilesPerSlot: {},
      newVariantSlots: []
    });
    expect(result).toHaveLength(0);
  });

  it('新規バリアント → isNew: true、ファイル件数', () => {
    const newSlot: NewEditVariantSlot = {
      id: 'new-variant-1',
      label: '新規',
      files: [new File([''], 'b.zip'), new File([''], 'c.zip')],
      contentTypeId: 'manga',
      maturityRatingId: '',
      score: null,
      creators: [],
      tags: []
    };
    const result = computeVariantDiffs({
      initialSlots: [baseMain],
      existingSlots: [baseMain],
      newFilesPerSlot: {},
      newVariantSlots: [newSlot]
    });
    expect(result).toHaveLength(1);
    expect(result[0].isNew).toBe(true);
    expect(result[0].fileAddedCount).toBe(2);
    expect(result[0].label).toBe('新規');
    expect(result[0].scoreChanged).toBe(false);
  });

  it('新規バリアントでファイルなし → 除外', () => {
    const newSlot: NewEditVariantSlot = {
      id: 'new-variant-2',
      label: '空',
      files: [],
      contentTypeId: 'manga',
      maturityRatingId: '',
      score: null,
      creators: [],
      tags: []
    };
    const result = computeVariantDiffs({
      initialSlots: [baseMain],
      existingSlots: [baseMain],
      newFilesPerSlot: {},
      newVariantSlots: [newSlot]
    });
    expect(result).toHaveLength(0);
  });

  it('thumbnailFile が設定された場合 thumbnailChanged = true', () => {
    const init = makeVariant(1);
    const curr = makeVariant(1, { thumbnailFile: new File(['img'], 'thumb.jpg') });
    const result = computeVariantDiffs({
      initialSlots: [baseMain, init],
      existingSlots: [baseMain, curr],
      newFilesPerSlot: {},
      newVariantSlots: []
    });
    expect(result).toHaveLength(1);
    expect(result[0].thumbnailChanged).toBe(true);
  });

  it('ページから選んだサムネ（thumbnailPageRef）も thumbnailChanged = true', () => {
    const init = makeVariant(1);
    const curr = makeVariant(1, { thumbnailPageRef: 3 });
    const result = computeVariantDiffs({
      initialSlots: [baseMain, init],
      existingSlots: [baseMain, curr],
      newFilesPerSlot: {},
      newVariantSlots: []
    });
    expect(result).toHaveLength(1);
    expect(result[0].thumbnailChanged).toBe(true);
  });

  it('動画フレームから選んだサムネ（thumbnailFrameRef）も thumbnailChanged = true', () => {
    const init = makeVariant(1);
    const curr = makeVariant(1, { thumbnailFrameRef: { fileIndex: 0, ms: 1500 } });
    const result = computeVariantDiffs({
      initialSlots: [baseMain, init],
      existingSlots: [baseMain, curr],
      newFilesPerSlot: {},
      newVariantSlots: []
    });
    expect(result).toHaveLength(1);
    expect(result[0].thumbnailChanged).toBe(true);
  });

  it('thumbnailFile が未変更（undefined）の場合 thumbnailChanged = false', () => {
    const slot = makeVariant(1);
    const result = computeVariantDiffs({
      initialSlots: [baseMain, slot],
      existingSlots: [baseMain, slot],
      newFilesPerSlot: {},
      newVariantSlots: []
    });
    expect(result).toHaveLength(0);
  });
});

describe('記事の子を含む content', () => {
  it('記事の子がスロットに居なくても差分は出ず、variantUpdates 用の行にも混ざらない', () => {
    const slots = buildInitialExistingSlots({
      label: null,
      files: [],
      childVariants: [
        {
          id: 6,
          title: '記事',
          label: null,
          score: null,
          contentType: '',
          contentTypeId: 'article',
          maturityRatingId: 'all',
          thumbnailUrl: null,
          creators: [],
          tags: [],
          files: []
        }
      ]
    });
    expect(slots.some((s) => s.contentId === 6)).toBe(false);
    expect(
      computeVariantDiffs({
        initialSlots: slots,
        existingSlots: slots,
        newFilesPerSlot: {},
        newVariantSlots: []
      })
    ).toEqual([]);
  });

  it('thumbnailUrl はスロットのプレビュー、contentTypeId は今の作品形式（空は null）', () => {
    const init = makeVariant(1, { contentTypeId: 'manga' });
    const curr = makeVariant(1, { contentTypeId: 'cg', thumbnailPreview: '/thumb/1.webp' });
    const empty = makeVariant(2, { contentTypeId: '', thumbnailPreview: '' });
    const result = computeVariantDiffs({
      initialSlots: [baseMain, init, makeVariant(2, { contentTypeId: 'manga' })],
      existingSlots: [baseMain, curr, empty],
      newFilesPerSlot: {},
      newVariantSlots: []
    });
    expect(result[0]).toMatchObject({ thumbnailUrl: '/thumb/1.webp', contentTypeId: 'cg' });
    expect(result[1]).toMatchObject({ thumbnailUrl: null, contentTypeId: null });
  });
});
