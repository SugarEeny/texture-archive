// @vitest-environment jsdom
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { useOverlayEntry } from './useOverlayEntry';
import type { OverlayEntryTarget } from './useOverlayEntry';
import {
  OverlayPlaybackMockProvider,
  createMockOverlayPlaybackValue
} from '../test-utils/mockOverlayPlayback';
import type { MainItemRef } from '../utils/overlayLayers';

const target: OverlayEntryTarget = {
  contentTypeId: 'audio',
  contentId: 2,
  fileIndex: 0,
  title: '曲',
  thumbnailUrl: '/t.jpg',
  durationMs: 1000
};

function wrap(main: MainItemRef, addLayer = vi.fn()) {
  const value = createMockOverlayPlaybackValue({ mainItem: main, addLayer });
  return ({ children }: { children: ReactNode }) =>
    createElement(OverlayPlaybackMockProvider, { value, children });
}

describe('useOverlayEntry', () => {
  it('Provider が無ければ supported / available ともに false', () => {
    const { result } = renderHook(() => useOverlayEntry(target));
    expect(result.current).toMatchObject({ supported: false, available: false, reason: null });
  });

  it('メインが無ければ available=false で理由を返す', () => {
    const { result } = renderHook(() => useOverlayEntry(target), { wrapper: wrap(null) });
    expect(result.current.supported).toBe(true);
    expect(result.current.available).toBe(false);
    expect(result.current.reason).toBe('再生中のものがある時だけ重ねられます');
  });

  it('メインと同じものは理由付きで不可', () => {
    const { result } = renderHook(() => useOverlayEntry(target), {
      wrapper: wrap({ contentId: 2, fileIndex: 0 })
    });
    expect(result.current.available).toBe(false);
    expect(result.current.reason).toBe('今再生しているファイルです');
  });

  it('追加できる時は available=true で add が addLayer を正しい引数で呼ぶ', () => {
    const addLayer = vi.fn();
    const { result } = renderHook(() => useOverlayEntry(target), {
      wrapper: wrap({ contentId: 1, fileIndex: 0 }, addLayer)
    });
    expect(result.current).toMatchObject({ available: true, reason: null });
    result.current.add();
    expect(addLayer).toHaveBeenCalledWith({
      kind: 'audio',
      contentId: 2,
      fileIndex: 0,
      title: '曲',
      thumbnailUrl: '/t.jpg',
      durationMs: 1000
    });
  });

  it('動画は kind=video で渡る', () => {
    const addLayer = vi.fn();
    const { result } = renderHook(() => useOverlayEntry({ ...target, contentTypeId: 'video' }), {
      wrapper: wrap({ contentId: 1, fileIndex: 0 }, addLayer)
    });
    result.current.add();
    expect(addLayer).toHaveBeenCalledWith(expect.objectContaining({ kind: 'video' }));
  });

  it('音声 / 動画以外の作品と target=null は対象外', () => {
    const w = wrap({ contentId: 1, fileIndex: 0 });
    const a = renderHook(() => useOverlayEntry({ ...target, contentTypeId: 'manga' }), {
      wrapper: w
    });
    expect(a.result.current).toMatchObject({ supported: false, available: false });
    const b = renderHook(() => useOverlayEntry(null), { wrapper: w });
    expect(b.result.current.supported).toBe(false);
  });
});
