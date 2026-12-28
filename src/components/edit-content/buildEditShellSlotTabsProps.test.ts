import { describe, it, expect, vi } from 'vitest';
import { buildEditShellSlotTabsProps } from './buildEditShellSlotTabsProps';
import type { EditShellSlotsLike } from './EditContentShellTypes';

function makeParams(overrides: { thumbnailPreview?: string } = {}) {
  const page = {
    thumbnailPreview: overrides.thumbnailPreview ?? '',
    thumbnailEntryName: 'cover.png',
    setThumbnail: vi.fn(),
    setThumbnailFromPage: vi.fn(),
    setThumbnailFromFrame: vi.fn()
  };
  const slots = {
    selectedSlotId: 'main',
    setSelectedSlotId: vi.fn(),
    setVariantThumbnail: vi.fn(),
    setVariantThumbnailFromPage: vi.fn(),
    setVariantThumbnailFromFrame: vi.fn()
  } as unknown as EditShellSlotsLike;
  const form = { content: { id: 7, contentTypeId: 'manga', path: null, files: [], createdAt: '' } };
  const archiveEntriesPerSlot = { main: new Map() };
  return { page, slots, form, archiveEntriesPerSlot };
}

describe('buildEditShellSlotTabsProps', () => {
  it('main の情報とサムネの有無を props に写す', () => {
    const params = makeParams({ thumbnailPreview: 'blob:x' });
    const props = buildEditShellSlotTabsProps(params);
    expect(props.mainContentId).toBe(7);
    expect(props.mainContentTypeId).toBe('manga');
    expect(props.mainThumbnailEntryName).toBe('cover.png');
    expect(props.mainHasThumbnail).toBe(true);
    expect(props.selectedSlotId).toBe('main');
    expect(props.archiveEntriesPerSlot).toBe(params.archiveEntriesPerSlot);
  });

  it('サムネが無ければ mainHasThumbnail は false', () => {
    expect(buildEditShellSlotTabsProps(makeParams()).mainHasThumbnail).toBe(false);
  });

  it('main スロットのサムネ操作は page 側へ振り分ける', () => {
    const params = makeParams();
    const props = buildEditShellSlotTabsProps(params);
    const file = new File(['x'], 'a.png');
    props.onSetThumbnailFromPage?.('main', 3, 'blob:p', 'p3.png');
    props.onSetThumbnailFromFrame?.('main', 1, 1500, 'blob:f');
    props.onSetThumbnailFromFile?.('main', file, 'blob:file');
    expect(params.page.setThumbnailFromPage).toHaveBeenCalledWith(3, 'blob:p', 'p3.png');
    expect(params.page.setThumbnailFromFrame).toHaveBeenCalledWith(1, 1500, 'blob:f');
    expect(params.page.setThumbnail).toHaveBeenCalledWith(file, 'blob:file');
    expect(params.slots.setVariantThumbnailFromPage).not.toHaveBeenCalled();
    expect(params.slots.setVariantThumbnailFromFrame).not.toHaveBeenCalled();
    expect(params.slots.setVariantThumbnail).not.toHaveBeenCalled();
  });

  it('バリアントのサムネ操作は slots 側へ slotId ごと振り分ける', () => {
    const params = makeParams();
    const props = buildEditShellSlotTabsProps(params);
    const file = new File(['x'], 'a.png');
    props.onSetThumbnailFromPage?.('v1', 2, 'blob:p', 'p2.png');
    props.onSetThumbnailFromFrame?.('v1', 0, 500, 'blob:f');
    props.onSetThumbnailFromFile?.('v1', file, 'blob:file');
    expect(params.slots.setVariantThumbnailFromPage).toHaveBeenCalledWith(
      'v1',
      2,
      'blob:p',
      'p2.png'
    );
    expect(params.slots.setVariantThumbnailFromFrame).toHaveBeenCalledWith('v1', 0, 500, 'blob:f');
    expect(params.slots.setVariantThumbnail).toHaveBeenCalledWith('v1', file, 'blob:file');
    expect(params.page.setThumbnailFromPage).not.toHaveBeenCalled();
    expect(params.page.setThumbnail).not.toHaveBeenCalled();
  });
});
