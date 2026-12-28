import { renderHook, act } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { useContentSelection } from './useContentSelection';

describe('useContentSelection', () => {
  const allIds = ['a', 'b', 'c', 'd', 'e'];

  const makeEvent = (opts: { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean } = {}) =>
    ({ metaKey: false, ctrlKey: false, shiftKey: false, ...opts }) as unknown as React.MouseEvent;

  it('初期状態では何も選択されていない', () => {
    const { result } = renderHook(() => useContentSelection());
    expect(result.current.selectedIds.size).toBe(0);
    expect(result.current.selectionMode).toBe(false);
    expect(result.current.selectedCount).toBe(0);
  });

  it('Cmd+click で単体選択・true を返す', () => {
    const { result } = renderHook(() => useContentSelection());
    let returned = false;
    act(() => {
      returned = result.current.handleCardClick('a', 0, allIds, makeEvent({ metaKey: true }));
    });
    expect(returned).toBe(true);
    expect(result.current.isSelected('a')).toBe(true);
    expect(result.current.selectedCount).toBe(1);
  });

  it('Ctrl+click で単体選択・true を返す', () => {
    const { result } = renderHook(() => useContentSelection());
    let returned = false;
    act(() => {
      returned = result.current.handleCardClick('a', 0, allIds, makeEvent({ ctrlKey: true }));
    });
    expect(returned).toBe(true);
    expect(result.current.isSelected('a')).toBe(true);
  });

  it('Cmd+click 2回 → トグル解除', () => {
    const { result } = renderHook(() => useContentSelection());
    act(() => {
      result.current.handleCardClick('a', 0, allIds, makeEvent({ metaKey: true }));
    });
    act(() => {
      result.current.handleCardClick('a', 0, allIds, makeEvent({ metaKey: true }));
    });
    expect(result.current.isSelected('a')).toBe(false);
    expect(result.current.selectedCount).toBe(0);
  });

  it('選択なし・通常click → false を返す', () => {
    const { result } = renderHook(() => useContentSelection());
    let returned = true;
    act(() => {
      returned = result.current.handleCardClick('a', 0, allIds, makeEvent());
    });
    expect(returned).toBe(false);
    expect(result.current.selectedCount).toBe(0);
  });

  // ゴミ箱は遷移先が無いので、最初の1クリックから選択に倒す必要がある
  // （既定の「選択なし・通常click → false」だと何も起きないまま終わる）
  it('alwaysToggle: 選択なし・通常click でもトグルして true を返す', () => {
    const { result } = renderHook(() => useContentSelection());
    let returned = false;
    act(() => {
      returned = result.current.handleCardClick('a', 0, allIds, makeEvent(), {
        alwaysToggle: true
      });
    });
    expect(returned).toBe(true);
    expect(result.current.isSelected('a')).toBe(true);
    // 選択モードに入ることでヘッダーが選択モードバーへ切り替わる
    expect(result.current.selectionMode).toBe(true);
  });

  it('alwaysToggle: 2回目のクリックで選択が外れる', () => {
    const { result } = renderHook(() => useContentSelection());
    act(() => {
      result.current.handleCardClick('a', 0, allIds, makeEvent(), { alwaysToggle: true });
    });
    act(() => {
      result.current.handleCardClick('a', 0, allIds, makeEvent(), { alwaysToggle: true });
    });
    expect(result.current.isSelected('a')).toBe(false);
  });

  it('alwaysToggle でも Shift+click は範囲選択のまま', () => {
    const { result } = renderHook(() => useContentSelection());
    act(() => {
      result.current.handleCardClick('a', 0, allIds, makeEvent(), { alwaysToggle: true });
    });
    act(() => {
      result.current.handleCardClick('c', 2, allIds, makeEvent({ shiftKey: true }), {
        alwaysToggle: true
      });
    });
    expect(result.current.selectedCount).toBe(3);
  });

  it('selectionMode 中・通常click → トグル・true を返す', () => {
    const { result } = renderHook(() => useContentSelection());
    act(() => {
      result.current.handleCardClick('a', 0, allIds, makeEvent({ metaKey: true }));
    });
    let returned = false;
    act(() => {
      returned = result.current.handleCardClick('b', 1, allIds, makeEvent());
    });
    expect(returned).toBe(true);
    expect(result.current.isSelected('b')).toBe(true);
  });

  it('Shift+click・lastSelectedIndex なし → 単体選択', () => {
    const { result } = renderHook(() => useContentSelection());
    let returned = false;
    act(() => {
      returned = result.current.handleCardClick('b', 1, allIds, makeEvent({ shiftKey: true }));
    });
    expect(returned).toBe(true);
    expect(result.current.isSelected('b')).toBe(true);
    expect(result.current.selectedCount).toBe(1);
  });

  it('Shift+click → 範囲選択（小→大）', () => {
    const { result } = renderHook(() => useContentSelection());
    act(() => {
      result.current.handleCardClick('a', 0, allIds, makeEvent({ metaKey: true }));
    });
    act(() => {
      result.current.handleCardClick('c', 2, allIds, makeEvent({ shiftKey: true }));
    });
    expect(result.current.isSelected('a')).toBe(true);
    expect(result.current.isSelected('b')).toBe(true);
    expect(result.current.isSelected('c')).toBe(true);
    expect(result.current.selectedCount).toBe(3);
  });

  it('Shift+click → 範囲選択（逆方向）', () => {
    const { result } = renderHook(() => useContentSelection());
    act(() => {
      result.current.handleCardClick('c', 2, allIds, makeEvent({ metaKey: true }));
    });
    act(() => {
      result.current.handleCardClick('a', 0, allIds, makeEvent({ shiftKey: true }));
    });
    expect(result.current.isSelected('a')).toBe(true);
    expect(result.current.isSelected('b')).toBe(true);
    expect(result.current.isSelected('c')).toBe(true);
    expect(result.current.selectedCount).toBe(3);
  });

  it('addToSelection → 選択追加・selectionMode が true になる', () => {
    const { result } = renderHook(() => useContentSelection());
    act(() => {
      result.current.addToSelection('a');
    });
    expect(result.current.isSelected('a')).toBe(true);
    expect(result.current.selectionMode).toBe(true);
  });

  it('removeFromSelection → 指定 id のみ解除', () => {
    const { result } = renderHook(() => useContentSelection());
    act(() => {
      result.current.addToSelection('a');
      result.current.addToSelection('b');
    });
    act(() => {
      result.current.removeFromSelection('a');
    });
    expect(result.current.isSelected('a')).toBe(false);
    expect(result.current.isSelected('b')).toBe(true);
    expect(result.current.selectedCount).toBe(1);
  });

  it('removeFromSelection → 最後の1件を解除しても selectionMode は維持', () => {
    const { result } = renderHook(() => useContentSelection());
    act(() => {
      result.current.addToSelection('a');
    });
    act(() => {
      result.current.removeFromSelection('a');
    });
    expect(result.current.selectedCount).toBe(0);
    expect(result.current.selectionMode).toBe(true);
  });

  it('clearSelection → 全解除・selectionMode が false になる', () => {
    const { result } = renderHook(() => useContentSelection());
    act(() => {
      result.current.addToSelection('a');
      result.current.addToSelection('b');
    });
    act(() => {
      result.current.clearSelection();
    });
    expect(result.current.selectedCount).toBe(0);
    expect(result.current.selectionMode).toBe(false);
  });

  it('isSelected と selectedCount が正確', () => {
    const { result } = renderHook(() => useContentSelection());
    act(() => {
      result.current.addToSelection('a');
      result.current.addToSelection('c');
    });
    expect(result.current.isSelected('a')).toBe(true);
    expect(result.current.isSelected('b')).toBe(false);
    expect(result.current.isSelected('c')).toBe(true);
    expect(result.current.selectedCount).toBe(2);
  });
});
