import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EDGE_FRAME_DEBOUNCE_MS, useLoopEdgeFrames } from './useLoopEdgeFrames';

/** Image の差し替え。src を代入した順に作られ、テストが load / error を撃つ */
class FakeImage {
  static all: FakeImage[] = [];
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  src = '';
  constructor() {
    FakeImage.all.push(this);
  }
}

const args = { contentId: 5, fileIndex: 1, version: 'v1', a: 10, b: 20 };

function flush() {
  act(() => {
    vi.advanceTimersByTime(EDGE_FRAME_DEBOUNCE_MS + 1);
  });
}
function load(img: FakeImage, ok = true) {
  act(() => (ok ? img.onload?.() : img.onerror?.()));
}

describe('useLoopEdgeFrames', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeImage.all = [];
    vi.stubGlobal('Image', FakeImage);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('A は side=at、B は side=before の URL を ms で作り、読み終わるまで null / loading', () => {
    const { result } = renderHook(() => useLoopEdgeFrames(args));
    expect(result.current.aUrl).toBeNull();
    expect(result.current.aLoading).toBe(true);
    const urls = FakeImage.all.map((i) => i.src);
    expect(urls).toContain('/api/contents/5/video/frame/exact?fileIndex=1&t=10000&side=at&v=v1');
    expect(urls).toContain(
      '/api/contents/5/video/frame/exact?fileIndex=1&t=20000&side=before&v=v1'
    );
    FakeImage.all.forEach((i) => load(i));
    expect(result.current.aUrl).toContain('side=at');
    expect(result.current.bUrl).toContain('side=before');
    expect(result.current.aLoading).toBe(false);
    expect(result.current.bLoading).toBe(false);
  });

  it('動かしている間は 150ms のデバウンスで取得を増やさず、新しい画像が来るまで前の画像を残す', () => {
    const { result, rerender } = renderHook((p) => useLoopEdgeFrames(p), { initialProps: args });
    FakeImage.all.forEach((i) => load(i));
    const first = result.current.aUrl;
    const created = FakeImage.all.length;
    rerender({ ...args, a: 10.1 });
    rerender({ ...args, a: 10.2 });
    // デバウンス中は新しい先読みを作らず、前の画像のまま loading
    expect(FakeImage.all.length).toBe(created);
    expect(result.current.aUrl).toBe(first);
    expect(result.current.aLoading).toBe(true);
    flush();
    // 先読み開始後も、読み終わるまでは前の画像
    expect(result.current.aUrl).toBe(first);
    expect(result.current.aLoading).toBe(true);
    const next = FakeImage.all.at(-1) as FakeImage;
    expect(next.src).toContain('t=10200');
    load(next);
    expect(result.current.aUrl).toContain('t=10200');
    expect(result.current.aLoading).toBe(false);
  });

  it('読み込みに失敗したら前の画像を残して loading を落とす', () => {
    const { result, rerender } = renderHook((p) => useLoopEdgeFrames(p), { initialProps: args });
    FakeImage.all.forEach((i) => load(i));
    const first = result.current.aUrl;
    rerender({ ...args, a: 11 });
    flush();
    load(FakeImage.all.at(-1) as FakeImage, false);
    expect(result.current.aUrl).toBe(first);
    expect(result.current.aLoading).toBe(false);
  });
});
