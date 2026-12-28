import { describe, it, expect } from 'vitest';
import { resolveActiveSlotView } from './resolveActiveSlotView';
import type { ExistingEditSlot } from '../../../hooks/useEditFileSlots/types';

function createSlot(overrides: Partial<ExistingEditSlot> = {}): ExistingEditSlot {
  return {
    kind: 'existing-variant',
    id: 'v1',
    contentId: 10,
    label: 'variant1',
    files: [],
    markedForDeletion: false,
    ...overrides
  };
}

const mainProps = {
  mainContentId: 1,
  mainContentTypeId: 'manga',
  mainThumbnailEntryName: 'cover.jpg',
  mainHasThumbnail: true
};

describe('resolveActiveSlotView', () => {
  it('existing-main はメイン側の props からサムネ情報を解決する', () => {
    const view = resolveActiveSlotView(createSlot({ kind: 'existing-main' }), mainProps);
    expect(view.thumbnailContentId).toBe(1);
    expect(view.thumbnailEntryName).toBe('cover.jpg');
    expect(view.hasThumbnail).toBe(true);
    expect(view.slotContentTypeId).toBe('manga');
  });

  it('existing-variant はスロット自身のフィールドから解決する', () => {
    const view = resolveActiveSlotView(
      createSlot({
        contentId: 42,
        thumbnailEntryName: 'v.jpg',
        thumbnailPreview: 'blob:x',
        contentTypeId: 'cg'
      }),
      mainProps
    );
    expect(view.thumbnailContentId).toBe(42);
    expect(view.thumbnailEntryName).toBe('v.jpg');
    expect(view.hasThumbnail).toBe(true);
    expect(view.slotContentTypeId).toBe('cg');
  });

  it('activeExisting が undefined なら全て空/false', () => {
    const view = resolveActiveSlotView(undefined, mainProps);
    expect(view.thumbnailContentId).toBeUndefined();
    expect(view.hasThumbnail).toBe(false);
    expect(view.hasExistingArchive).toBe(false);
    expect(view.hasExistingImagePages).toBe(false);
    expect(view.hasExistingPdf).toBe(false);
    expect(view.hasExistingVideo).toBe(false);
  });

  it('hasExistingArchive: cbz/zip ファイルがあるとき true', () => {
    const slot = createSlot({
      files: [{ fileIndex: 0, fileName: 'content.cbz', length: 10, fileSize: null }]
    });
    expect(resolveActiveSlotView(slot, mainProps).hasExistingArchive).toBe(true);
    const noArchive = createSlot({
      files: [{ fileIndex: 0, fileName: 'a.jpg', length: null, fileSize: null }]
    });
    expect(resolveActiveSlotView(noArchive, mainProps).hasExistingArchive).toBe(false);
  });

  it('hasExistingImagePages: image タイプかつ画像ファイルがあるとき true', () => {
    const files = [{ fileIndex: 0, fileName: 'a.jpg', length: null, fileSize: null }];
    const imageSlot = createSlot({ contentTypeId: 'image', files });
    expect(resolveActiveSlotView(imageSlot, mainProps).hasExistingImagePages).toBe(true);
    const mangaSlot = createSlot({ contentTypeId: 'manga', files });
    expect(resolveActiveSlotView(mangaSlot, mainProps).hasExistingImagePages).toBe(false);
  });

  it('hasExistingPdf: 単一 .pdf ファイルで true', () => {
    const slot = createSlot({
      files: [{ fileIndex: 0, fileName: 'book.pdf', length: 10, fileSize: null }]
    });
    expect(resolveActiveSlotView(slot, mainProps).hasExistingPdf).toBe(true);
  });

  it('hasExistingVideo: video タイプかつサーバ側ファイルありで true', () => {
    const slot = createSlot({
      contentTypeId: 'video',
      files: [{ fileIndex: 0, fileName: 'ep1.mp4', length: 60000, fileSize: null }]
    });
    expect(resolveActiveSlotView(slot, mainProps).hasExistingVideo).toBe(true);
    const empty = createSlot({ contentTypeId: 'video', files: [] });
    expect(resolveActiveSlotView(empty, mainProps).hasExistingVideo).toBe(false);
  });

  it('existing-main の hasThumbnail は mainHasThumbnail 未指定なら false', () => {
    const view = resolveActiveSlotView(createSlot({ kind: 'existing-main' }), {
      ...mainProps,
      mainHasThumbnail: undefined
    });
    expect(view.hasThumbnail).toBe(false);
  });
});
