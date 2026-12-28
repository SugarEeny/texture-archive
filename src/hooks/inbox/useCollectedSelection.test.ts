import { renderHook, act } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { useCollectedSelection } from './useCollectedSelection';
import type { CollectedItem } from '../../services/api/inboxApi';

function item(id: number): CollectedItem {
  return {
    id,
    platformId: 3,
    platform: 'サイトA',
    platformProvisional: false,
    externalId: `RJ0${id}`,
    url: 'https://example.test',
    payload: { title: `作品${id}`, creators: [], tagNames: [] },
    missing: [],
    articleBodyLength: null,
    hasThumbnail: false,
    thumbnailUrl: null,
    linkedContent: null,
    moduleVersion: 1,
    collectedAt: '2026-09-01T00:00:00.000Z',
    receivedAt: '2026-09-01T00:00:00.000Z',
    purchased: false,
    fileSetGroups: []
  };
}

const ITEMS = [item(1), item(2), item(3), item(4), item(5)];

const makeEvent = (opts: { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean } = {}) =>
  ({ metaKey: false, ctrlKey: false, shiftKey: false, ...opts }) as unknown as React.MouseEvent;

describe('useCollectedSelection', () => {
  it('初期状態では何も選択されておらず選択モードでもない', () => {
    const { result } = renderHook(() => useCollectedSelection());
    expect(result.current.selectedIds.size).toBe(0);
    expect(result.current.selectionMode).toBe(false);
    expect(result.current.selectedCount).toBe(0);
  });

  it('修飾キー無し・選択モード外のクリックは false を返し何も選択しない', () => {
    const { result } = renderHook(() => useCollectedSelection());
    let returned = true;
    act(() => {
      returned = result.current.handleRowClick(ITEMS[0], 0, ITEMS, makeEvent());
    });
    expect(returned).toBe(false);
    expect(result.current.selectedCount).toBe(0);
    expect(result.current.selectionMode).toBe(false);
  });

  it('Cmd+click でトグル選択し選択モードへ入る', () => {
    const { result } = renderHook(() => useCollectedSelection());
    let returned = false;
    act(() => {
      returned = result.current.handleRowClick(ITEMS[0], 0, ITEMS, makeEvent({ metaKey: true }));
    });
    expect(returned).toBe(true);
    expect(result.current.isSelected(1)).toBe(true);
    expect(result.current.selectionMode).toBe(true);
    expect(result.current.selectedCount).toBe(1);
  });

  it('Ctrl+click でもトグル選択する', () => {
    const { result } = renderHook(() => useCollectedSelection());
    act(() => {
      result.current.handleRowClick(ITEMS[0], 0, ITEMS, makeEvent({ ctrlKey: true }));
    });
    expect(result.current.isSelected(1)).toBe(true);
  });

  it('Shift+click で直前のアンカーから範囲選択する', () => {
    const { result } = renderHook(() => useCollectedSelection());
    act(() => {
      result.current.handleRowClick(ITEMS[1], 1, ITEMS, makeEvent({ metaKey: true }));
    });
    act(() => {
      result.current.handleRowClick(ITEMS[3], 3, ITEMS, makeEvent({ shiftKey: true }));
    });
    expect(result.current.selectedCount).toBe(3);
    expect(result.current.isSelected(2)).toBe(true);
    expect(result.current.isSelected(3)).toBe(true);
    expect(result.current.isSelected(4)).toBe(true);
  });

  it('Shift+click は逆順（後ろから前）でも範囲を選ぶ', () => {
    const { result } = renderHook(() => useCollectedSelection());
    act(() => {
      result.current.handleRowClick(ITEMS[3], 3, ITEMS, makeEvent({ metaKey: true }));
    });
    act(() => {
      result.current.handleRowClick(ITEMS[1], 1, ITEMS, makeEvent({ shiftKey: true }));
    });
    expect(result.current.selectedCount).toBe(3);
    expect(result.current.isSelected(2)).toBe(true);
    expect(result.current.isSelected(3)).toBe(true);
    expect(result.current.isSelected(4)).toBe(true);
  });

  it('選択モード中は修飾キー無しのクリックもトグルとして扱う', () => {
    const { result } = renderHook(() => useCollectedSelection());
    act(() => {
      result.current.handleRowClick(ITEMS[0], 0, ITEMS, makeEvent({ metaKey: true }));
    });
    let returned = false;
    act(() => {
      returned = result.current.handleRowClick(ITEMS[1], 1, ITEMS, makeEvent());
    });
    expect(returned).toBe(true);
    expect(result.current.isSelected(2)).toBe(true);
    expect(result.current.selectedCount).toBe(2);
  });

  it('全部外れたら選択モードを抜ける', () => {
    const { result } = renderHook(() => useCollectedSelection());
    act(() => {
      result.current.handleRowClick(ITEMS[0], 0, ITEMS, makeEvent({ metaKey: true }));
    });
    expect(result.current.selectionMode).toBe(true);
    act(() => {
      result.current.handleRowClick(ITEMS[0], 0, ITEMS, makeEvent({ metaKey: true }));
    });
    expect(result.current.selectedCount).toBe(0);
    expect(result.current.selectionMode).toBe(false);
  });

  it('selectAll は渡した items 全部を選択する', () => {
    const { result } = renderHook(() => useCollectedSelection());
    act(() => {
      result.current.selectAll(ITEMS);
    });
    expect(result.current.selectedCount).toBe(5);
    expect(result.current.selectionMode).toBe(true);
  });

  it('enterSelectionMode は 0 件でも選択モードに入る', () => {
    const { result } = renderHook(() => useCollectedSelection());
    act(() => {
      result.current.enterSelectionMode();
    });
    expect(result.current.selectedCount).toBe(0);
    expect(result.current.selectionMode).toBe(true);

    // 0 件のまま素のクリックをしても選択モード中はトグル扱い
    let returned = false;
    act(() => {
      returned = result.current.handleRowClick(ITEMS[0], 0, ITEMS, makeEvent());
    });
    expect(returned).toBe(true);
    expect(result.current.isSelected(1)).toBe(true);
  });

  it('clear で選択モードを抜け選択も空にする', () => {
    const { result } = renderHook(() => useCollectedSelection());
    act(() => {
      result.current.enterSelectionMode();
      result.current.toggle(ITEMS[0], 0);
    });
    expect(result.current.selectedCount).toBe(1);
    act(() => {
      result.current.clear();
    });
    expect(result.current.selectedCount).toBe(0);
    expect(result.current.selectionMode).toBe(false);
  });

  it('toggle はチェックボックス操作を想定して単体をトグルする', () => {
    const { result } = renderHook(() => useCollectedSelection());
    act(() => {
      result.current.toggle(ITEMS[2], 2);
    });
    expect(result.current.isSelected(3)).toBe(true);
    act(() => {
      result.current.toggle(ITEMS[2], 2);
    });
    expect(result.current.isSelected(3)).toBe(false);
  });
});
