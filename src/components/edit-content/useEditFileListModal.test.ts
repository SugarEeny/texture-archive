import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useEditFileListModal } from './useEditFileListModal';

type Input = Parameters<typeof useEditFileListModal>[0];

function makeTabs(files: Array<{ fileName: string }>, selectedSlotId?: string): Input {
  return {
    slots: {
      existingSlots: [
        { kind: 'existing-main', id: 'main', label: '', files, markedForDeletion: false },
        {
          kind: 'existing-variant',
          id: 'v1',
          contentId: 5,
          label: '',
          files: [],
          markedForDeletion: false
        }
      ],
      newVariantSlots: [],
      newFilesPerSlot: {}
    } as unknown as Input['slots'],
    selectedSlotId,
    mainContentTypeId: 'manga'
  };
}

describe('useEditFileListModal', () => {
  it('開ける中身が無ければ openForActive は undefined', () => {
    const { result } = renderHook(() => useEditFileListModal(makeTabs([{ fileName: 'a.jpg' }])));
    expect(result.current.openForActive).toBeUndefined();
    expect(result.current.slotId).toBeNull();
  });

  it('見ているスロットで開き、close で null に戻る', () => {
    const { result } = renderHook(() =>
      useEditFileListModal(makeTabs([{ fileName: 'a.cbz' }], 'main'))
    );
    act(() => result.current.openForActive?.());
    expect(result.current.slotId).toBe('main');
    act(() => result.current.close());
    expect(result.current.slotId).toBeNull();
  });

  it('別スロットを見ていて中身が無ければ undefined', () => {
    const { result } = renderHook(() =>
      useEditFileListModal(makeTabs([{ fileName: 'a.cbz' }], 'v1'))
    );
    expect(result.current.openForActive).toBeUndefined();
  });
});
