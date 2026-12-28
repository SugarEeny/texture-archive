import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useLocalEntryThumbnail } from './useLocalEntryThumbnail';

describe('useLocalEntryThumbnail', () => {
  it('選んだスロットで、プレビューが同じ間だけエントリ名を返す', () => {
    const { result } = renderHook(() => useLocalEntryThumbnail());
    expect(result.current.nameFor('main', 'blob:a')).toBeUndefined();

    act(() => result.current.remember('main', 'blob:a', '001.jpg'));
    expect(result.current.nameFor('main', 'blob:a')).toBe('001.jpg');
  });

  it('別のスロット・別のプレビュー（別のものを選んだ / リセットした）では無効', () => {
    const { result } = renderHook(() => useLocalEntryThumbnail());
    act(() => result.current.remember('main', 'blob:a', '001.jpg'));
    expect(result.current.nameFor('v1', 'blob:a')).toBeUndefined();
    expect(result.current.nameFor('main', 'blob:b')).toBeUndefined();
    expect(result.current.nameFor('main', '')).toBeUndefined();
    expect(result.current.nameFor('main', undefined)).toBeUndefined();
  });

  it('エントリ名なし（画像・動画のフレーム）で選び直すと忘れる', () => {
    const { result } = renderHook(() => useLocalEntryThumbnail());
    act(() => result.current.remember('main', 'blob:a', '001.jpg'));
    act(() => result.current.remember('main', 'blob:a'));
    expect(result.current.nameFor('main', 'blob:a')).toBeUndefined();
  });
});
