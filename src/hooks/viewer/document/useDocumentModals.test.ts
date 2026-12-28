import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useDocumentModals } from './useDocumentModals';
import type { DocumentBookmarkItem } from '../../../components/viewer/document/DocumentTocModal';

// 目次 → しおり編集は目次を開いたまま編集を重ねる。実履歴で「上だけ閉じる」ことを確かめる

const depth = () => (history.state as { __modalDepth?: number } | null)?.__modalDepth ?? 0;
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));
const bookmark = { id: 1 } as unknown as DocumentBookmarkItem;

function openTocThenEdit() {
  const hook = renderHook(() => useDocumentModals());
  act(() => hook.result.current.setTocOpen(true));
  act(() => hook.result.current.setEditingBookmark(bookmark));
  return hook;
}

describe('useDocumentModals: 目次としおり編集の重なり', () => {
  beforeEach(() => {
    history.pushState({}, '');
  });

  it('重ねて開くと履歴は 2 段', () => {
    const { result } = openTocThenEdit();
    expect(result.current.tocOpen).toBe(true);
    expect(result.current.editingBookmark).not.toBeNull();
    expect(depth()).toBe(2);
  });

  it('編集だけ閉じても、落ち着いた後に目次は開いたままで深さ 1', async () => {
    const { result } = openTocThenEdit();

    act(() => result.current.setEditingBookmark(null));
    await settle();

    expect(result.current.tocOpen).toBe(true);
    expect(depth()).toBe(1);
  });

  it('重なった状態で戻ると編集だけ閉じる', async () => {
    const { result } = openTocThenEdit();

    act(() => history.back());

    await waitFor(() => expect(result.current.editingBookmark).toBeNull());
    await settle();
    expect(result.current.tocOpen).toBe(true);
    expect(depth()).toBe(1);
  });
});
