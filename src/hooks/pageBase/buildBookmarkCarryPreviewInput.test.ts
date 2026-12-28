import { describe, it, expect } from 'vitest';
import { buildBookmarkCarryPreviewInput } from './buildBookmarkCarryPreviewInput';

const file = (fileIndex: number, fileName: string) => ({ fileIndex, fileName }) as never;
const png = (name: string) => new File(['x'], name);

describe('buildBookmarkCarryPreviewInput', () => {
  it('メインの keep と新しいファイルの名前を body にし、削除が無ければ hasDeletion は false', () => {
    const { body, fileRebuildRoute } = buildBookmarkCarryPreviewInput({
      contentId: 5,
      contentTypeId: 'manga',
      mainSlotFiles: [file(0, 'a.png')],
      slots: { existingSlots: [], newFilesPerSlot: { main: [png('b.png')] } },
      archiveEntriesPerSlot: {}
    });
    expect(body).toEqual({ slots: [{ contentId: 5, keep: null, newFiles: [{ name: 'b.png' }] }] });
    expect(fileRebuildRoute).toEqual({ hasDeletion: false, unit: 'page' });
  });

  it('ファイルを消すと keep は確定で送るものと同じになり、動画の単位は file', () => {
    const { body, fileRebuildRoute } = buildBookmarkCarryPreviewInput({
      contentId: 5,
      contentTypeId: 'video',
      mainSlotFiles: [file(0, 'a.mp4'), file(1, 'b.mp4')],
      slots: { existingSlots: [], deletedExistingFilesPerSlot: { main: new Set([0]) } },
      archiveEntriesPerSlot: {}
    });
    expect(body.slots[0].keep).toEqual([{ fileIndex: 1, entryName: null }]);
    expect(fileRebuildRoute).toEqual({ hasDeletion: true, unit: 'file' });
  });

  it('既存バリアントは keep を持つときだけ後ろに足す', () => {
    const { body } = buildBookmarkCarryPreviewInput({
      contentId: 5,
      contentTypeId: 'manga',
      mainSlotFiles: [],
      slots: {
        existingSlots: [
          { id: 'v1', kind: 'existing-variant', contentId: 9, files: [file(0, 'v.png')] }
        ],
        newFilesPerSlot: { v1: [png('w.png')] }
      },
      archiveEntriesPerSlot: {}
    });
    expect(body.slots[1]).toEqual({
      contentId: 9,
      keep: [{ fileIndex: 0, entryName: null }],
      newFiles: [{ name: 'w.png' }]
    });
  });
});
