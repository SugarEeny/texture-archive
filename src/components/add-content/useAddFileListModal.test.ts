import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { createMockFileSlot } from '../../test-utils/mockFileSlot';
import { useAddFileListModal } from './useAddFileListModal';

const file = new File(['a'], 'a.jpg');
const withFile = (id: string) => createMockFileSlot({ id, files: [file] });

describe('useAddFileListModal', () => {
  it('手元ファイルが無ければ openForSelected は undefined', () => {
    const { result } = renderHook(() =>
      useAddFileListModal({
        fileSlots: [createMockFileSlot({ id: 'main' })],
        selectedSlotId: 'main'
      })
    );
    expect(result.current.openForSelected).toBeUndefined();
  });

  it('openForSelected は選択中スロットで開く', () => {
    const slots = [withFile('main'), withFile('v1')];
    const { result } = renderHook(() =>
      useAddFileListModal({ fileSlots: slots, selectedSlotId: 'v1' })
    );
    act(() => result.current.openForSelected?.());
    expect(result.current.state).toEqual({ slotId: 'v1', initialFile: undefined });
  });

  it('selectedSlotId が無効なら先頭スロットで開く', () => {
    const slots = [withFile('main'), withFile('v1')];
    const { result } = renderHook(() =>
      useAddFileListModal({ fileSlots: slots, selectedSlotId: 'gone' })
    );
    act(() => result.current.openForSelected?.());
    expect(result.current.state?.slotId).toBe('main');
  });

  it('open は初期選択ファイルを持ち、close で null に戻る', () => {
    const { result } = renderHook(() =>
      useAddFileListModal({ fileSlots: [withFile('main')], selectedSlotId: 'main' })
    );
    act(() => result.current.open('main', file));
    expect(result.current.state).toEqual({ slotId: 'main', initialFile: file });
    act(() => result.current.close());
    expect(result.current.state).toBeNull();
  });

  it('別スロットにだけ手元ファイルがあるとき openForSelected は undefined', () => {
    const slots = [createMockFileSlot({ id: 'main' }), withFile('v1')];
    const { result } = renderHook(() =>
      useAddFileListModal({ fileSlots: slots, selectedSlotId: 'main' })
    );
    expect(result.current.openForSelected).toBeUndefined();
  });

  it('選択中スロットに手元ファイルがあれば openForSelected は関数', () => {
    const slots = [createMockFileSlot({ id: 'main' }), withFile('v1')];
    const { result } = renderHook(() =>
      useAddFileListModal({ fileSlots: slots, selectedSlotId: 'v1' })
    );
    expect(result.current.openForSelected).toBeTypeOf('function');
  });
});
