import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoController, type MediaControllerPersistence } from './useVideoController';

function makePersistence(overrides?: Partial<MediaControllerPersistence>) {
  return {
    loadVolume: vi.fn(() => ({ volume: 0.5, muted: true })),
    saveVolume: vi.fn(),
    loadRate: vi.fn(() => 1.5),
    ...overrides
  };
}

describe('useVideoController persistence 注入', () => {
  it('要素未生成（ref=null）の間は注入した loadVolume / loadRate が初期状態になる', () => {
    // 要素があるとマウント時の sync() が要素の実値で上書きするため、null ref で初期値を検証する
    const ref = { current: null };
    const persistence = makePersistence();
    const { result } = renderHook(() => useVideoController(ref, persistence));
    expect(result.current.volume).toBe(0.5);
    expect(result.current.muted).toBe(true);
    expect(result.current.rate).toBe(1.5);
  });

  it('volumechange で注入した saveVolume が呼ばれる', () => {
    const ref = { current: document.createElement('audio') };
    const persistence = makePersistence();
    renderHook(() => useVideoController(ref, persistence));
    act(() => {
      ref.current.volume = 0.3;
      ref.current.dispatchEvent(new Event('volumechange'));
    });
    expect(persistence.saveVolume).toHaveBeenCalledWith({ volume: 0.3, muted: false });
  });

  it('HTMLAudioElement の ref でもイベント購読が機能する', () => {
    const ref = { current: document.createElement('audio') };
    const persistence = makePersistence();
    const { result } = renderHook(() => useVideoController(ref, persistence));
    act(() => {
      ref.current.dispatchEvent(new Event('seeking'));
    });
    expect(result.current.seeking).toBe(true);
    act(() => {
      ref.current.dispatchEvent(new Event('seeked'));
    });
    expect(result.current.seeking).toBe(false);
  });

  it('persistence 未指定時は既定（video ストア）で volume=1 から始まる', () => {
    const ref = { current: document.createElement('video') };
    const { result } = renderHook(() => useVideoController(ref));
    expect(result.current.volume).toBe(1);
    expect(result.current.rate).toBe(1);
  });
});

describe('useVideoController シーク位置の楽観更新', () => {
  // persistence は effect deps に入るため、レンダーごとに作り直さず安定参照を渡す
  const persistence = makePersistence();

  it('seek 直後は timeupdate を待たず currentTime に反映される', () => {
    // 待つとシークバーが「クリック位置→旧位置→クリック位置」と往復して見える（回帰テスト）
    const ref = { current: document.createElement('audio') };
    const { result } = renderHook(() => useVideoController(ref, persistence));
    act(() => {
      result.current.seek(42);
    });
    expect(ref.current.currentTime).toBe(42);
    expect(result.current.currentTime).toBe(42);
  });

  it('seekBy 直後も timeupdate を待たず currentTime に反映される', () => {
    const ref = { current: document.createElement('audio') };
    ref.current.currentTime = 10;
    const { result } = renderHook(() => useVideoController(ref, persistence));
    act(() => {
      result.current.seekBy(5);
    });
    expect(result.current.currentTime).toBe(15);
  });

  it('seeked でブラウザの実位置へ収束する（範囲外シークのクランプ是正）', () => {
    const ref = { current: document.createElement('audio') };
    const { result } = renderHook(() => useVideoController(ref, persistence));
    act(() => {
      result.current.seek(999);
    });
    act(() => {
      // ブラウザが seekable 範囲へクランプした状況を模す
      ref.current.currentTime = 60;
      ref.current.dispatchEvent(new Event('seeked'));
    });
    expect(result.current.currentTime).toBe(60);
  });
});
