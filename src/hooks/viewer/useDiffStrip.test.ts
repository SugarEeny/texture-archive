import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDiffStrip } from './useDiffStrip';
import type { DiffGroupLike } from '../../utils/diffGroups';

const navigateMock = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock
}));

const ref = (contentId: number, page: number) => ({ contentId, page });

const GROUP: DiffGroupLike = {
  groupNo: 0,
  pages: [ref(1, 3), ref(1, 4), ref(2, 1)]
};

function baseInput(overrides: Partial<Parameters<typeof useDiffStrip>[0]> = {}) {
  return {
    contentId: 1,
    currentPage: 3,
    groups: [GROUP],
    loaded: true,
    onGoto: vi.fn(),
    ...overrides
  };
}

beforeEach(() => {
  navigateMock.mockClear();
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('useDiffStrip', () => {
  it('所属のあるページでは toggle() で開く', () => {
    const { result } = renderHook(() => useDiffStrip(baseInput()));
    expect(result.current.open).toBe(false);
    act(() => result.current.toggle());
    expect(result.current.open).toBe(true);
    expect(result.current.visible).toBe(true);
  });

  it('所属の無いページでは toggle() しても開かない', () => {
    const { result } = renderHook(() => useDiffStrip(baseInput({ currentPage: 999 })));
    act(() => result.current.toggle());
    expect(result.current.open).toBe(false);
    expect(result.current.visible).toBe(false);
  });

  it('close() で閉じる', () => {
    const { result } = renderHook(() => useDiffStrip(baseInput()));
    act(() => result.current.toggle());
    expect(result.current.open).toBe(true);
    act(() => result.current.close());
    expect(result.current.open).toBe(false);
  });

  it('開いたまま所属の無いページへ移ると visible は false、所属のあるページへ戻ると true（open は保つ）', () => {
    const { result, rerender } = renderHook((props) => useDiffStrip(props), {
      initialProps: baseInput()
    });
    act(() => result.current.toggle());
    expect(result.current.visible).toBe(true);

    rerender(baseInput({ currentPage: 999 }));
    expect(result.current.open).toBe(true);
    expect(result.current.visible).toBe(false);
    expect(result.current.group).toBeNull();

    rerender(baseInput({ currentPage: 4 }));
    expect(result.current.open).toBe(true);
    expect(result.current.visible).toBe(true);
  });

  it('index は 1 始まり、count はグループのページ数', () => {
    const { result } = renderHook(() => useDiffStrip(baseInput({ currentPage: 4 })));
    expect(result.current.index).toBe(2);
    expect(result.current.count).toBe(3);
  });

  describe('jump', () => {
    it('同じ contentId なら onGoto を呼ぶ', () => {
      const onGoto = vi.fn();
      const { result } = renderHook(() => useDiffStrip(baseInput({ onGoto })));
      act(() => result.current.jump(ref(1, 4)));
      expect(onGoto).toHaveBeenCalledWith(4);
      expect(navigateMock).not.toHaveBeenCalled();
    });

    it('別の contentId なら navigate(replace) を ?page= 付きで呼ぶ', () => {
      const onGoto = vi.fn();
      const { result } = renderHook(() => useDiffStrip(baseInput({ onGoto })));
      act(() => result.current.jump(ref(2, 1)));
      expect(onGoto).not.toHaveBeenCalled();
      expect(navigateMock).toHaveBeenCalledWith('/contents/2/view?page=1', { replace: true });
    });
  });

  describe('[ ] キー操作', () => {
    it('] キーでグループ内の次のページへ jump する', () => {
      const onGoto = vi.fn();
      const { result } = renderHook(() => useDiffStrip(baseInput({ onGoto })));
      act(() => result.current.toggle());

      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true }));
      });
      expect(onGoto).toHaveBeenCalledWith(4);
    });

    it('[ キーでグループ内の前のページへ jump する', () => {
      const onGoto = vi.fn();
      const { result } = renderHook(() => useDiffStrip(baseInput({ currentPage: 4, onGoto })));
      act(() => result.current.toggle());

      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: '[', bubbles: true }));
      });
      expect(onGoto).toHaveBeenCalledWith(3);
    });

    it('端ではクランプして jump しない（循環しない）', () => {
      const onGoto = vi.fn();
      // currentPage=1 (contentId=2) はグループの末尾
      const { result } = renderHook(() =>
        useDiffStrip(baseInput({ contentId: 2, currentPage: 1, onGoto }))
      );
      act(() => result.current.toggle());

      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true }));
      });
      expect(onGoto).not.toHaveBeenCalled();
      expect(navigateMock).not.toHaveBeenCalled();
    });

    it('ダイアログが開いている間は [ ] を無視する', () => {
      const onGoto = vi.fn();
      const { result } = renderHook(() => useDiffStrip(baseInput({ onGoto })));
      act(() => result.current.toggle());
      document.body.innerHTML = '<div role="dialog"></div>';
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true }));
      });
      document.body.innerHTML = '';
      expect(onGoto).not.toHaveBeenCalled();
    });

    it('visible=false（閉じている）間は [ ] を無視する', () => {
      const onGoto = vi.fn();
      renderHook(() => useDiffStrip(baseInput({ onGoto })));

      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true }));
      });
      expect(onGoto).not.toHaveBeenCalled();
    });

    it('input にフォーカス中（イベントの target が input）は無視する', () => {
      const onGoto = vi.fn();
      const input = document.createElement('input');
      document.body.appendChild(input);
      input.focus();

      const { result } = renderHook(() => useDiffStrip(baseInput({ onGoto })));
      act(() => result.current.toggle());

      act(() => {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true }));
      });
      expect(onGoto).not.toHaveBeenCalled();
    });

    it('unmount すると keydown 購読を解除する', () => {
      const onGoto = vi.fn();
      const { result, unmount } = renderHook(() => useDiffStrip(baseInput({ onGoto })));
      act(() => result.current.toggle());
      unmount();

      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true }));
      });
      expect(onGoto).not.toHaveBeenCalled();
    });
  });
});
