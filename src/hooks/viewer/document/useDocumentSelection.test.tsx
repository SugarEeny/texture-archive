import { act, renderHook } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useDocumentSelection } from './useDocumentSelection';

function buildContainer(): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML =
    '<div data-doc-offset="0">あいうえお</div><div data-doc-offset="6">かきくけこ</div>';
  document.body.appendChild(el);
  return el;
}

function selectRange(startNode: Node, startOff: number, endNode: Node, endOff: number) {
  const range = document.createRange();
  range.setStart(startNode, startOff);
  range.setEnd(endNode, endOff);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
}

describe('useDocumentSelection', () => {
  it('選択範囲をグローバルオフセット範囲として返す', () => {
    const container = buildContainer();
    const { result } = renderHook(() => {
      const ref = useRef(container);
      return useDocumentSelection(ref);
    });

    const first = container.querySelector('[data-doc-offset="0"]')!.firstChild!;
    const second = container.querySelector('[data-doc-offset="6"]')!.firstChild!;
    act(() => selectRange(first, 1, second, 3));

    expect(result.current.selection).toEqual({ start: 1, end: 9 });
  });

  it('選択が collapse したら null', () => {
    const container = buildContainer();
    const { result } = renderHook(() => {
      const ref = useRef(container);
      return useDocumentSelection(ref);
    });
    const first = container.querySelector('[data-doc-offset="0"]')!.firstChild!;
    act(() => selectRange(first, 2, first, 2));
    expect(result.current.selection).toBeNull();
  });

  it('clear で選択状態を消す', () => {
    const container = buildContainer();
    const { result } = renderHook(() => {
      const ref = useRef(container);
      return useDocumentSelection(ref);
    });
    const first = container.querySelector('[data-doc-offset="0"]')!.firstChild!;
    act(() => selectRange(first, 0, first, 3));
    expect(result.current.selection).not.toBeNull();
    act(() => result.current.clear());
    expect(result.current.selection).toBeNull();
  });

  // フロートメニューを閉じる合図。選択を広げる間（selectionchange が連続する）に
  // 何度も呼ぶと、ユーザーが選択中に開き直したメニューまで閉じてしまう
  it('選択が始まった時だけ onSelectStart を 1 回呼ぶ', () => {
    const container = buildContainer();
    const onSelectStart = vi.fn();
    renderHook(() => {
      const ref = useRef(container);
      return useDocumentSelection(ref, onSelectStart);
    });
    const first = container.querySelector('[data-doc-offset="0"]')!.firstChild!;
    act(() => selectRange(first, 0, first, 1));
    act(() => selectRange(first, 0, first, 3));
    expect(onSelectStart).toHaveBeenCalledTimes(1);
  });

  it('選択を解いてから選び直すと onSelectStart をもう一度呼ぶ', () => {
    const container = buildContainer();
    const onSelectStart = vi.fn();
    renderHook(() => {
      const ref = useRef(container);
      return useDocumentSelection(ref, onSelectStart);
    });
    const first = container.querySelector('[data-doc-offset="0"]')!.firstChild!;
    act(() => selectRange(first, 0, first, 2));
    act(() => selectRange(first, 2, first, 2));
    act(() => selectRange(first, 1, first, 3));
    expect(onSelectStart).toHaveBeenCalledTimes(2);
  });

  it('コンテナ外の選択は無視する', () => {
    const container = buildContainer();
    const outside = document.createElement('p');
    outside.textContent = 'そと';
    document.body.appendChild(outside);
    const { result } = renderHook(() => {
      const ref = useRef(container);
      return useDocumentSelection(ref);
    });
    act(() => selectRange(outside.firstChild!, 0, outside.firstChild!, 2));
    expect(result.current.selection).toBeNull();
  });
});
