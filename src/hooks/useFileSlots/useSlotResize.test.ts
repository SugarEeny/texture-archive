import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import type React from 'react';
import { useSlotResize } from './useSlotResize';

function fakeReactMouseEvent(clientY: number): React.MouseEvent {
  return {
    preventDefault: () => {},
    stopPropagation: () => {},
    clientY
  } as unknown as React.MouseEvent;
}

function dispatchMouse(type: string, clientY: number) {
  document.dispatchEvent(new MouseEvent(type, { clientY, bubbles: true }));
}

afterEach(() => {
  document.body.style.cursor = '';
});

describe('useSlotResize', () => {
  it('startResize 後の mousemove で対象スロットの高さが更新される', () => {
    const { result } = renderHook(() => useSlotResize());

    act(() => {
      result.current.startResize(fakeReactMouseEvent(100), 'slot1', 200);
    });
    expect(document.body.style.cursor).toBe('ns-resize');

    act(() => {
      dispatchMouse('mousemove', 150);
    });
    expect(result.current.slotListHeights['slot1']).toBe(250);
  });

  it('mouseup でリサイズ終了し、以後の mousemove は高さに反映されない', () => {
    const { result } = renderHook(() => useSlotResize());

    act(() => {
      result.current.startResize(fakeReactMouseEvent(100), 'slot1', 200);
    });
    act(() => {
      dispatchMouse('mousemove', 150);
    });
    act(() => {
      dispatchMouse('mouseup', 150);
    });
    expect(document.body.style.cursor).toBe('');

    act(() => {
      dispatchMouse('mousemove', 500);
    });
    expect(result.current.slotListHeights['slot1']).toBe(250);
  });

  it('高さは 0 未満にならない', () => {
    const { result } = renderHook(() => useSlotResize());

    act(() => {
      result.current.startResize(fakeReactMouseEvent(400), 'slot1', 100);
    });
    act(() => {
      dispatchMouse('mousemove', 0);
    });
    expect(result.current.slotListHeights['slot1']).toBe(0);
  });

  it('再度 startResize すると新しい基準で高さが更新される', () => {
    const { result } = renderHook(() => useSlotResize());

    act(() => {
      result.current.startResize(fakeReactMouseEvent(100), 'slot1', 200);
    });
    act(() => {
      dispatchMouse('mouseup', 100);
    });
    act(() => {
      result.current.startResize(fakeReactMouseEvent(0), 'slot2', 50);
    });
    act(() => {
      dispatchMouse('mousemove', 30);
    });
    expect(result.current.slotListHeights['slot2']).toBe(80);
  });
});
