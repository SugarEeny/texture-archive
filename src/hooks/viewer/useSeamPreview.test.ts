import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSeamPreview } from './useSeamPreview';

class FakeAudio {
  static instances: FakeAudio[] = [];
  static reject = false;
  src: string;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  play = vi.fn(() =>
    FakeAudio.reject ? Promise.reject(new Error('NotAllowed')) : Promise.resolve()
  );
  pause = vi.fn();
  removeAttribute = vi.fn();
  constructor(src: string) {
    this.src = src;
    FakeAudio.instances.push(this);
  }
}

describe('useSeamPreview', () => {
  beforeEach(() => {
    FakeAudio.instances = [];
    FakeAudio.reject = false;
    vi.stubGlobal('Audio', FakeAudio);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('play は呼び出しの中で同期的に Audio を作って play() し、先に onBeforePlay を呼ぶ', () => {
    const order: string[] = [];
    const onBefore = vi.fn(() => order.push('before'));
    const { result } = renderHook(() => useSeamPreview('/u1', onBefore));
    act(() => {
      result.current.play();
      order.push('after-call');
      // 同期の間にもう作られて play されている
      expect(FakeAudio.instances).toHaveLength(1);
      expect(FakeAudio.instances[0].src).toBe('/u1');
      expect(FakeAudio.instances[0].play).toHaveBeenCalledTimes(1);
    });
    expect(order).toEqual(['before', 'after-call']);
    expect(result.current.playing).toBe(true);
  });

  it('再生中にもう一度 play すると止まる', () => {
    const { result } = renderHook(() => useSeamPreview('/u1'));
    act(() => result.current.play());
    act(() => result.current.play());
    expect(FakeAudio.instances[0].pause).toHaveBeenCalled();
    expect(result.current.playing).toBe(false);
  });

  it('終わったら playing=false', () => {
    const { result } = renderHook(() => useSeamPreview('/u1'));
    act(() => result.current.play());
    act(() => FakeAudio.instances[0].onended?.());
    expect(result.current.playing).toBe(false);
  });

  it('play() が拒否されたら playing=false に戻る', async () => {
    const { result } = renderHook(() => useSeamPreview('/u1'));
    FakeAudio.reject = true;
    await act(async () => result.current.play());
    expect(result.current.playing).toBe(false);
  });

  it('url が変わると止める（戻しても再開扱いにならない）', () => {
    const { result, rerender } = renderHook(({ u }) => useSeamPreview(u), {
      initialProps: { u: '/u1' }
    });
    act(() => result.current.play());
    rerender({ u: '/u2' });
    expect(FakeAudio.instances[0].pause).toHaveBeenCalled();
    expect(result.current.playing).toBe(false);
    rerender({ u: '/u1' });
    expect(result.current.playing).toBe(false);
  });

  it('アンマウントで止める', () => {
    const { result, unmount } = renderHook(() => useSeamPreview('/u1'));
    act(() => result.current.play());
    unmount();
    expect(FakeAudio.instances[0].pause).toHaveBeenCalled();
    expect(FakeAudio.instances[0].removeAttribute).toHaveBeenCalledWith('src');
  });
});
