import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useDocumentWheel } from './useDocumentWheel';

interface HarnessProps {
  enabled: boolean;
  next: () => void;
  prev: () => void;
  scrollMode?: boolean;
  writingMode?: 'horizontal' | 'vertical';
  scrollByReading?: (delta: number) => void;
}

function setup(enabled = true, extra?: Omit<HarnessProps, 'enabled' | 'next' | 'prev'>) {
  const next = vi.fn();
  const prev = vi.fn();
  const scrollByReading = vi.fn();
  const surface = document.createElement('div');
  document.body.appendChild(surface);
  renderHook(() =>
    useDocumentWheel({
      el: surface,
      viewportExtent: 600,
      enabled,
      next,
      prev,
      scrollByReading,
      ...extra
    })
  );
  return { next, prev, scrollByReading, surface };
}

function wheel(el: HTMLElement, init: WheelEventInit) {
  el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init }));
}

describe('useDocumentWheel', () => {
  it('下方向のホイールで next、上方向で prev を呼ぶ', () => {
    const { next, prev, surface } = setup();
    wheel(surface, { deltaY: 120 });
    expect(next).toHaveBeenCalledTimes(1);
    wheel(surface, { deltaY: -120 });
    expect(prev).toHaveBeenCalledTimes(1);
  });

  it('deltaY が 0 のときは deltaX で送る（横スクロール系デバイス）', () => {
    const { next, prev, surface } = setup();
    wheel(surface, { deltaY: 0, deltaX: 40 });
    expect(next).toHaveBeenCalledTimes(1);
    wheel(surface, { deltaY: 0, deltaX: -40 });
    expect(prev).toHaveBeenCalledTimes(1);
  });

  it('移動量が 0 なら何もしない', () => {
    const { next, prev, surface } = setup();
    wheel(surface, { deltaY: 0, deltaX: 0 });
    expect(next).not.toHaveBeenCalled();
    expect(prev).not.toHaveBeenCalled();
  });

  it('enabled=false（モーダル表示中）では反応しない', () => {
    const { next, prev, surface } = setup(false);
    wheel(surface, { deltaY: 120 });
    wheel(surface, { deltaY: -120 });
    expect(next).not.toHaveBeenCalled();
    expect(prev).not.toHaveBeenCalled();
  });

  it('ページ全体のスクロールを抑止する', () => {
    const { surface } = setup();
    const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 });
    surface.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  // 回帰: 本文ロード中は要素が未マウント。初回 el=null のまま二度と購読されない穴を塞ぐ
  it('マウント時に要素がまだ無く、後から現れてもホイールが購読される', () => {
    const next = vi.fn();
    const surface = document.createElement('div');
    document.body.appendChild(surface);
    const { rerender } = renderHook(
      (el: HTMLElement | null) => useDocumentWheel({ el, enabled: true, next, prev: vi.fn() }),
      { initialProps: null as HTMLElement | null }
    );
    rerender(surface);
    wheel(surface, { deltaY: 120 });
    expect(next).toHaveBeenCalledTimes(1);
  });

  // 購読安定化: orchestrator の next/prev は毎レンダー新規アローのため、
  // ハンドラの identity 変化で非 passive リスナーが貼り直されないことを保証する
  describe('購読の安定化', () => {
    it('next の identity が変わる rerender でリスナーを貼り直さない', () => {
      const surface = document.createElement('div');
      document.body.appendChild(surface);
      const addSpy = vi.spyOn(surface, 'addEventListener');
      const { rerender } = renderHook(
        ({ next }: { next: () => void }) =>
          useDocumentWheel({ el: surface, enabled: true, next, prev: vi.fn() }),
        { initialProps: { next: vi.fn() } }
      );
      const initialCount = addSpy.mock.calls.filter(([type]) => type === 'wheel').length;
      rerender({ next: vi.fn() });
      const afterCount = addSpy.mock.calls.filter(([type]) => type === 'wheel').length;
      expect(initialCount).toBe(1);
      expect(afterCount).toBe(initialCount);
      addSpy.mockRestore();
    });

    it('rerender 後のイベントでは最新の next が呼ばれる（stale closure にならない）', () => {
      const first = vi.fn();
      const second = vi.fn();
      const surface = document.createElement('div');
      document.body.appendChild(surface);
      const { rerender } = renderHook(
        ({ next }: { next: () => void }) =>
          useDocumentWheel({ el: surface, enabled: true, next, prev: vi.fn() }),
        { initialProps: { next: first } }
      );
      rerender({ next: second });
      wheel(surface, { deltaY: 120 });
      expect(first).not.toHaveBeenCalled();
      expect(second).toHaveBeenCalledTimes(1);
    });
  });

  describe('スクロールモード', () => {
    it('横書きではリスナーを貼らない（ネイティブの縦スクロールに任せる）', () => {
      const { next, prev, scrollByReading, surface } = setup(true, {
        scrollMode: true,
        writingMode: 'horizontal'
      });
      const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 });
      surface.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(next).not.toHaveBeenCalled();
      expect(prev).not.toHaveBeenCalled();
      expect(scrollByReading).not.toHaveBeenCalled();
    });

    it('縦書きではホイールの上下を横方向のスクロールへ変換する', () => {
      const { next, scrollByReading, surface } = setup(true, {
        scrollMode: true,
        writingMode: 'vertical'
      });
      wheel(surface, { deltaY: 120 });
      // ホイール下 = 読み進む（正の値）
      expect(scrollByReading).toHaveBeenCalledWith(120);
      wheel(surface, { deltaY: -120 });
      expect(scrollByReading).toHaveBeenCalledWith(-120);
      // ページ送りは呼ばれない
      expect(next).not.toHaveBeenCalled();
    });

    it('縦書きではネイティブの横スクロールを抑止して自前で動かす', () => {
      const { surface } = setup(true, { scrollMode: true, writingMode: 'vertical' });
      const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 });
      surface.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    });
  });
});
