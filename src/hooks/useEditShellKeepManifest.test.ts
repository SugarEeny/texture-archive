import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useEditShellKeepManifest } from './useEditShellKeepManifest';

const imageFile = { fileIndex: 0, fileName: 'a.png' } as never;
const variantFile = { fileIndex: 0, fileName: 'v.png' } as never;

function variantSlot(overrides: Record<string, unknown> = {}) {
  return {
    id: 'variant_9',
    kind: 'existing-variant',
    contentId: 9,
    files: [variantFile],
    ...overrides
  };
}

describe('useEditShellKeepManifest', () => {
  it('main に削除が無ければ null を渡す（全置換のまま）', () => {
    const onConfirmed = vi.fn();
    const { result } = renderHook(() =>
      useEditShellKeepManifest({
        mainSlotFiles: [imageFile],
        slots: { existingSlots: [] },
        archiveEntriesPerSlot: {},
        onConfirmed
      })
    );

    result.current();

    expect(onConfirmed).toHaveBeenCalledWith(null, {});
  });

  it('main のファイルを消すと残りを keep として渡す', () => {
    const onConfirmed = vi.fn();
    const second = { fileIndex: 1, fileName: 'b.png' } as never;
    const { result } = renderHook(() =>
      useEditShellKeepManifest({
        mainSlotFiles: [imageFile, second],
        slots: {
          existingSlots: [],
          deletedExistingFilesPerSlot: { main: new Set([1]) }
        },
        archiveEntriesPerSlot: {},
        onConfirmed
      })
    );

    result.current();

    expect(onConfirmed).toHaveBeenCalledWith([{ fileIndex: 0, entryName: null }], {});
  });

  it('既存の差分へ追加だけしたときは、削除が無くても全 keep を渡す（APPEND）', () => {
    const onConfirmed = vi.fn();
    const { result } = renderHook(() =>
      useEditShellKeepManifest({
        mainSlotFiles: [imageFile],
        slots: {
          existingSlots: [variantSlot()],
          newFilesPerSlot: { variant_9: [new File(['x'], 'new.png')] }
        },
        archiveEntriesPerSlot: {},
        onConfirmed
      })
    );

    result.current();

    expect(onConfirmed).toHaveBeenCalledWith(null, {
      variant_9: [{ fileIndex: 0, entryName: null }]
    });
  });

  it('変更の無い差分と、削除予定の差分は keep に含めない', () => {
    const onConfirmed = vi.fn();
    const { result } = renderHook(() =>
      useEditShellKeepManifest({
        mainSlotFiles: [imageFile],
        slots: {
          existingSlots: [
            variantSlot(),
            variantSlot({ id: 'variant_10', contentId: 10, markedForDeletion: true })
          ],
          newFilesPerSlot: { variant_10: [new File(['x'], 'new.png')] }
        },
        archiveEntriesPerSlot: {},
        onConfirmed
      })
    );

    result.current();

    expect(onConfirmed).toHaveBeenCalledWith(null, {});
  });
});
