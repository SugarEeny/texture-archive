import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePullToRefresh, PULL_REFRESH_SNAP_MS } from './usePullToRefresh';

function touch(type: string, target: Element, x: number, y: number): TouchEvent {
  const e = new Event(type, { bubbles: true, cancelable: true });
  const list = type === 'touchend' || type === 'touchcancel' ? [] : [{ clientX: x, clientY: y }];
  Object.defineProperty(e, 'touches', { value: list });
  target.dispatchEvent(e);
  return e as TouchEvent;
}

describe('usePullToRefresh', () => {
  let root: HTMLElement;
  let content: HTMLElement;
  let onRefresh: Mock<() => void>;

  const setup = (enabled = true, getBlockedMessage?: () => string | null) => {
    const hook = renderHook(
      (p: { enabled: boolean }) => {
        const api = usePullToRefresh({
          el: root,
          enabled: p.enabled,
          onRefresh,
          getBlockedMessage
        });
        api.attachContent(content);
        return api;
      },
      { initialProps: { enabled } }
    );
    return hook;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    root = document.createElement('div');
    content = document.createElement('div');
    root.appendChild(content);
    document.body.appendChild(root);
    onRefresh = vi.fn();
  });
  afterEach(() => {
    vi.useRealTimers();
    root.remove();
  });

  it('下へ引くと追従し preventDefault する（抵抗 0.5）', () => {
    const { result } = setup();
    touch('touchstart', content, 100, 100);
    let e!: TouchEvent;
    act(() => {
      e = touch('touchmove', content, 100, 140);
    });
    expect(e.defaultPrevented).toBe(true);
    expect(content.style.transform).toBe('translateY(20px)');
    expect(result.current.phase).toBe('pulling');
  });

  it('しきい値を越えて離すと refreshing になり onRefresh を呼び止め位置で待つ', () => {
    const { result } = setup();
    touch('touchstart', content, 100, 100);
    act(() => {
      touch('touchmove', content, 100, 260);
    });
    expect(result.current.phase).toBe('armed');
    act(() => {
      touch('touchend', content, 0, 0);
    });
    expect(result.current.phase).toBe('refreshing');
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(content.style.transform).toBe('translateY(56px)');
  });

  it('越えずに離すと戻り、終わったら transform と transition を外す', () => {
    const { result } = setup();
    touch('touchstart', content, 100, 100);
    act(() => {
      touch('touchmove', content, 100, 140);
      touch('touchend', content, 0, 0);
    });
    expect(content.style.transform).toBe('translateY(0px)');
    act(() => {
      vi.advanceTimersByTime(PULL_REFRESH_SNAP_MS + 100);
    });
    expect(content.style.transform).toBe('');
    expect(content.style.transition).toBe('');
    expect(result.current.phase).toBe('idle');
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('transitionend でも戻りを完了する', () => {
    const { result } = setup();
    touch('touchstart', content, 100, 100);
    act(() => {
      touch('touchmove', content, 100, 140);
      touch('touchend', content, 0, 0);
    });
    act(() => {
      content.dispatchEvent(new Event('transitionend', { bubbles: true }));
    });
    expect(content.style.transform).toBe('');
    expect(result.current.phase).toBe('idle');
  });

  it('横優位 / 上向きは何もしない', () => {
    const { result } = setup();
    touch('touchstart', content, 100, 100);
    const e1 = touch('touchmove', content, 140, 110);
    expect(e1.defaultPrevented).toBe(false);
    const e2 = touch('touchmove', content, 140, 200);
    expect(e2.defaultPrevented).toBe(false);
    expect(content.style.transform).toBe('');
    expect(result.current.phase).toBe('idle');
    touch('touchstart', content, 100, 100);
    const e3 = touch('touchmove', content, 100, 60);
    expect(e3.defaultPrevented).toBe(false);
  });

  it('スクロール位置が先頭でない / 入力欄の上からは始まらない', () => {
    const { result } = setup();
    root.scrollTop = 20;
    touch('touchstart', content, 100, 100);
    touch('touchmove', content, 100, 200);
    expect(content.style.transform).toBe('');
    root.scrollTop = 0;
    const input = document.createElement('input');
    content.appendChild(input);
    touch('touchstart', input, 100, 100);
    touch('touchmove', input, 100, 200);
    expect(content.style.transform).toBe('');
    expect(result.current.phase).toBe('idle');
  });

  it('enabled=false ではリスナーを張らず、true から false で transform を外す', () => {
    const { rerender } = setup(false);
    touch('touchstart', content, 100, 100);
    touch('touchmove', content, 100, 200);
    expect(content.style.transform).toBe('');
    rerender({ enabled: true });
    touch('touchstart', content, 100, 100);
    act(() => {
      touch('touchmove', content, 100, 200);
    });
    expect(content.style.transform).not.toBe('');
    rerender({ enabled: false });
    expect(content.style.transform).toBe('');
  });

  it('アンマウントで transform を外す', () => {
    const { unmount } = setup();
    touch('touchstart', content, 100, 100);
    act(() => {
      touch('touchmove', content, 100, 200);
    });
    unmount();
    expect(content.style.transform).toBe('');
  });

  describe('ブロック', () => {
    it('文言があれば追従はするが phase は blocked・越えて離しても onRefresh を呼ばず idle に戻る', () => {
      const getMsg = vi.fn(() => 'ダメ');
      const { result } = setup(true, getMsg);
      touch('touchstart', content, 100, 100);
      act(() => {
        touch('touchmove', content, 100, 140);
      });
      expect(content.style.transform).toBe('translateY(20px)');
      expect(result.current.phase).toBe('blocked');
      expect(result.current.blockedMessage).toBe('ダメ');
      act(() => {
        touch('touchmove', content, 100, 260);
      });
      expect(result.current.phase).toBe('blocked');
      expect(getMsg).toHaveBeenCalledTimes(1);
      act(() => {
        touch('touchend', content, 0, 0);
      });
      expect(onRefresh).not.toHaveBeenCalled();
      expect(content.style.transform).toBe('translateY(0px)');
      act(() => {
        vi.advanceTimersByTime(PULL_REFRESH_SNAP_MS + 100);
      });
      expect(content.style.transform).toBe('');
      expect(result.current.phase).toBe('idle');
      expect(result.current.blockedMessage).toBeNull();
    });

    it('null を返せば通常どおり更新する', () => {
      const { result } = setup(true, () => null);
      touch('touchstart', content, 100, 100);
      act(() => {
        touch('touchmove', content, 100, 260);
      });
      expect(result.current.phase).toBe('armed');
      expect(result.current.blockedMessage).toBeNull();
      act(() => {
        touch('touchend', content, 0, 0);
      });
      expect(onRefresh).toHaveBeenCalledTimes(1);
    });
  });
});
