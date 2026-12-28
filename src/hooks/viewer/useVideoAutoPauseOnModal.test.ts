import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { RefObject } from 'react';
import { useVideoAutoPauseOnModal } from './useVideoAutoPauseOnModal';
import { resetVideoPauseOnModalForTest } from './useVideoPauseOnModal';

// localStorage モック（useVideoPauseOnModal が内部で使う）
const makeLocalStorageMock = () => {
  let store: Record<string, string> = {};
  return {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      store = {};
    }
  };
};
const localStorageMock = makeLocalStorageMock();
vi.stubGlobal('localStorage', localStorageMock);

const LS_KEY = 'ta:video:pauseOnModal';

/** フェイク video 要素を持つ RefObject を作る */
function makeVideoRef(paused: boolean) {
  const fake = {
    paused,
    pause: vi.fn(),
    play: vi.fn().mockResolvedValue(undefined)
  };
  return { current: fake } as unknown as RefObject<HTMLVideoElement | null>;
}

describe('useVideoAutoPauseOnModal', () => {
  beforeEach(() => {
    localStorageMock.clear();
    // useVideoPauseOnModal はモジュールレベルキャッシュを持つためテストごとに初期化
    resetVideoPauseOnModalForTest();
  });

  describe('設定 ON（既定）', () => {
    it('再生中にモーダルを開くと pause() が呼ばれる', () => {
      const videoRef = makeVideoRef(false); // paused=false → 再生中
      const { rerender } = renderHook(
        ({ anyModalOpen }) => useVideoAutoPauseOnModal(videoRef, anyModalOpen),
        { initialProps: { anyModalOpen: false } }
      );
      rerender({ anyModalOpen: true });
      expect(
        (videoRef.current as unknown as { pause: ReturnType<typeof vi.fn> }).pause
      ).toHaveBeenCalledTimes(1);
    });

    it('再生中にモーダルを開いて閉じると play() が呼ばれる', () => {
      const videoRef = makeVideoRef(false);
      const { rerender } = renderHook(
        ({ anyModalOpen }) => useVideoAutoPauseOnModal(videoRef, anyModalOpen),
        { initialProps: { anyModalOpen: false } }
      );
      rerender({ anyModalOpen: true }); // pause → wasPlaying=true
      rerender({ anyModalOpen: false }); // close → play 呼ばれるべき
      expect(
        (videoRef.current as unknown as { play: ReturnType<typeof vi.fn> }).play
      ).toHaveBeenCalledTimes(1);
    });

    it('停止中にモーダルを開いても pause() は呼ばれない', () => {
      const videoRef = makeVideoRef(true); // paused=true → 停止中
      const { rerender } = renderHook(
        ({ anyModalOpen }) => useVideoAutoPauseOnModal(videoRef, anyModalOpen),
        { initialProps: { anyModalOpen: false } }
      );
      rerender({ anyModalOpen: true });
      expect(
        (videoRef.current as unknown as { pause: ReturnType<typeof vi.fn> }).pause
      ).not.toHaveBeenCalled();
    });

    it('停止中にモーダルを開いて閉じても play() は呼ばれない', () => {
      const videoRef = makeVideoRef(true);
      const { rerender } = renderHook(
        ({ anyModalOpen }) => useVideoAutoPauseOnModal(videoRef, anyModalOpen),
        { initialProps: { anyModalOpen: false } }
      );
      rerender({ anyModalOpen: true });
      rerender({ anyModalOpen: false });
      expect(
        (videoRef.current as unknown as { play: ReturnType<typeof vi.fn> }).play
      ).not.toHaveBeenCalled();
    });
  });

  describe('設定 OFF（localStorage に "false"）', () => {
    beforeEach(() => {
      localStorageMock.setItem(LS_KEY, 'false');
    });

    it('再生中にモーダルを開いても pause() は呼ばれない', () => {
      const videoRef = makeVideoRef(false);
      const { rerender } = renderHook(
        ({ anyModalOpen }) => useVideoAutoPauseOnModal(videoRef, anyModalOpen),
        { initialProps: { anyModalOpen: false } }
      );
      rerender({ anyModalOpen: true });
      expect(
        (videoRef.current as unknown as { pause: ReturnType<typeof vi.fn> }).pause
      ).not.toHaveBeenCalled();
    });

    it('モーダルを閉じても play() は呼ばれない', () => {
      const videoRef = makeVideoRef(false);
      const { rerender } = renderHook(
        ({ anyModalOpen }) => useVideoAutoPauseOnModal(videoRef, anyModalOpen),
        { initialProps: { anyModalOpen: false } }
      );
      rerender({ anyModalOpen: true });
      rerender({ anyModalOpen: false });
      expect(
        (videoRef.current as unknown as { play: ReturnType<typeof vi.fn> }).play
      ).not.toHaveBeenCalled();
    });
  });

  it('videoRef.current が null のとき何もエラーを起こさない', () => {
    const nullRef = { current: null } as RefObject<HTMLVideoElement | null>;
    expect(() => {
      const { rerender } = renderHook(
        ({ anyModalOpen }) => useVideoAutoPauseOnModal(nullRef, anyModalOpen),
        { initialProps: { anyModalOpen: false } }
      );
      rerender({ anyModalOpen: true });
      rerender({ anyModalOpen: false });
    }).not.toThrow();
  });
});
