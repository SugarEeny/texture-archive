import { describe, it, expect } from 'vitest';
import {
  buildInitialExistingSlots,
  countHiddenArticleChildren,
  patchSlot,
  thumbnailPatchFromFile,
  thumbnailPatchFromPage,
  thumbnailPatchFromFrame,
  clearedThumbnailPatch,
  resetThumbnailPatch,
  prepareExistingSlotDrop
} from './existingSlotHelpers';
import type { ExistingEditSlot } from './types';

const file = (fileIndex: number, fileName: string) => ({
  fileIndex,
  fileName,
  length: null,
  fileSize: null
});

describe('buildInitialExistingSlots', () => {
  it('main + childVariants から ExistingEditSlot[] を構築する', () => {
    const slots = buildInitialExistingSlots({
      label: 'メイン',
      files: [file(0, 'a.cbz')],
      childVariants: [
        {
          id: 7,
          title: 'v',
          label: 'PDF版',
          score: 3,
          contentType: 'PDF',
          contentTypeId: 'pdf',
          maturityRatingId: 'general',
          thumbnailUrl: '/api/media/7/thumbnail',
          creators: [],
          tags: [],
          files: [file(0, 'b.pdf')]
        }
      ]
    });
    expect(slots).toHaveLength(2);
    expect(slots[0]).toMatchObject({
      kind: 'existing-main',
      id: 'main',
      label: 'メイン',
      markedForDeletion: false
    });
    expect(slots[1]).toMatchObject({
      kind: 'existing-variant',
      id: 'variant_7',
      contentId: 7,
      label: 'PDF版',
      contentTypeId: 'pdf',
      thumbnailPreview: '/api/media/7/thumbnail'
    });
  });

  it('label null / thumbnailUrl null は null / undefined に正規化される', () => {
    const slots = buildInitialExistingSlots({
      label: undefined,
      files: [],
      childVariants: [
        {
          id: 1,
          title: 'v',
          label: null,
          score: null,
          contentType: '',
          contentTypeId: 'manga',
          maturityRatingId: '',
          thumbnailUrl: null,
          creators: [],
          tags: [],
          files: []
        }
      ]
    });
    expect(slots[0].label).toBeNull();
    expect(slots[1].thumbnailPreview).toBeUndefined();
  });
});

describe('記事の子（childVariants）の扱い', () => {
  const child = (id: number, contentTypeId: string, label: string | null = null) => ({
    id,
    title: `t${id}`,
    label,
    score: null,
    contentType: '',
    contentTypeId,
    maturityRatingId: 'all',
    thumbnailUrl: null,
    creators: [],
    tags: [],
    files: [file(0, contentTypeId === 'article' ? 'article.md' : 'b.pdf')]
  });
  const content = {
    label: null,
    files: [file(0, 'a.cbz')],
    childVariants: [child(5, 'pdf'), child(6, 'article'), child(7, 'pdf')]
  };

  it('記事の子はファイルスロットに出さない', () => {
    const ids = buildInitialExistingSlots(content).map((s) => s.id);
    expect(ids).toEqual(['main', 'variant_5', 'variant_7']);
  });

  it('variantN の番号は記事の子を飛ばさず家族内の位置で数える', () => {
    const slots = buildInitialExistingSlots(content);
    expect(slots.map((s) => s.variantNumber)).toEqual([undefined, 1, 3]);
  });

  it('スロットに出さない記事の子の数を数える', () => {
    expect(countHiddenArticleChildren(content)).toBe(1);
  });
});

describe('サムネイルパッチ', () => {
  const base: ExistingEditSlot = {
    kind: 'existing-variant',
    id: 'v1',
    contentId: 1,
    label: null,
    files: [],
    markedForDeletion: false,
    thumbnailPreview: '/orig.jpg'
  };

  it('patchSlot: 対象 id のスロットのみパッチを適用する', () => {
    const other = { ...base, id: 'v2' };
    const next = patchSlot([base, other], 'v1', { label: 'x' });
    expect(next[0].label).toBe('x');
    expect(next[1].label).toBeNull();
  });

  it('thumbnailPatchFromFile: file/preview/entryName を設定し参照系をクリア', () => {
    const f = new File(['x'], 'x.jpg');
    expect(thumbnailPatchFromFile(f, 'blob:p', 'e.jpg')).toEqual({
      thumbnailFile: f,
      thumbnailPreview: 'blob:p',
      thumbnailEntryName: 'e.jpg',
      thumbnailPageRef: undefined,
      thumbnailFrameRef: undefined
    });
  });

  it('thumbnailPatchFromPage: pageRef を設定し file をクリア', () => {
    expect(thumbnailPatchFromPage(5, 'blob:p', 'e.jpg')).toEqual({
      thumbnailFile: undefined,
      thumbnailPreview: 'blob:p',
      thumbnailEntryName: 'e.jpg',
      thumbnailPageRef: 5,
      thumbnailFrameRef: undefined
    });
  });

  it('thumbnailPatchFromFrame: frameRef を設定し他をクリア', () => {
    expect(thumbnailPatchFromFrame(1, 3000, 'blob:p')).toEqual({
      thumbnailFile: undefined,
      thumbnailPreview: 'blob:p',
      thumbnailEntryName: undefined,
      thumbnailPageRef: undefined,
      thumbnailFrameRef: { fileIndex: 1, ms: 3000 }
    });
  });

  it('clearedThumbnailPatch: null クリア / resetThumbnailPatch: 元プレビューへ戻す', () => {
    expect(clearedThumbnailPatch()).toMatchObject({ thumbnailFile: null, thumbnailPreview: '' });
    expect(resetThumbnailPatch('/orig.jpg')).toMatchObject({
      thumbnailFile: undefined,
      thumbnailPreview: '/orig.jpg'
    });
  });
});

describe('prepareExistingSlotDrop', () => {
  const mainSlot: ExistingEditSlot = {
    kind: 'existing-main',
    id: 'main',
    label: null,
    files: [file(0, 'a.cbz'), file(1, 'b.cbz')],
    markedForDeletion: false
  };
  const variantSlot: ExistingEditSlot = {
    kind: 'existing-variant',
    id: 'v1',
    contentId: 1,
    label: null,
    files: [file(0, 'v.pdf')],
    markedForDeletion: false,
    contentTypeId: 'pdf'
  };

  it('削除マーク済みファイルを除外し、未コミット追加分と合成する', () => {
    const { syntheticSlot } = prepareExistingSlotDrop({
      slot: mainSlot,
      deleted: new Set([0]),
      pending: [new File(['x'], 'new.cbz')],
      pageContentTypeId: 'manga'
    });
    expect(syntheticSlot.files.map((f) => f.name)).toEqual(['b.cbz', 'new.cbz']);
  });

  it('主スロットは常にページの contentTypeId で検証する', () => {
    const { resolvedTypeId } = prepareExistingSlotDrop({
      slot: mainSlot,
      deleted: new Set(),
      pending: [],
      pageContentTypeId: 'manga'
    });
    expect(resolvedTypeId).toBe('manga');
  });

  it('バリアントは自身の contentTypeId、全削除後は制約なし("")', () => {
    const withContent = prepareExistingSlotDrop({
      slot: variantSlot,
      deleted: new Set(),
      pending: [],
      pageContentTypeId: 'manga'
    });
    expect(withContent.resolvedTypeId).toBe('pdf');

    const emptied = prepareExistingSlotDrop({
      slot: variantSlot,
      deleted: new Set([0]),
      pending: [],
      pageContentTypeId: 'manga'
    });
    expect(emptied.resolvedTypeId).toBe('');
  });

  it('slot 未解決（undefined）でも空の合成スロットを返す', () => {
    const { syntheticSlot, resolvedTypeId } = prepareExistingSlotDrop({
      slot: undefined,
      deleted: new Set(),
      pending: [],
      pageContentTypeId: 'manga'
    });
    expect(syntheticSlot.files).toEqual([]);
    expect(resolvedTypeId).toBe('');
  });
});
