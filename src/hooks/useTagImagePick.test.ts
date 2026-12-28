import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useTagImagePick } from './useTagImagePick';
import { ICON_MAX_BYTES } from '@/utils/entityIconFile';

const INITIAL_URL = '/api/media/tags/3/icon?v=icon-0123456789ab.png';

function png(name = 'new.png'): File {
  return new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });
}

let urlCounter = 0;

beforeEach(() => {
  urlCounter = 0;
  vi.mocked(URL.createObjectURL).mockReset();
  vi.mocked(URL.createObjectURL).mockImplementation(() => `blob:preview-${++urlCounter}`);
  vi.mocked(URL.revokeObjectURL).mockReset();
});

describe('useTagImagePick', () => {
  it('初期 URL が無ければ空で始まり、未変更なので送信内容を持たない', () => {
    const { result } = renderHook(() => useTagImagePick(null));
    expect(result.current.displayUrl).toBeNull();
    expect(result.current.isDirty).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.change).toBeUndefined();
  });

  it('登録済みの画像は初期 URL を表示し、未変更', () => {
    const { result } = renderHook(() => useTagImagePick(INITIAL_URL));
    expect(result.current.displayUrl).toBe(INITIAL_URL);
    expect(result.current.isDirty).toBe(false);
    expect(result.current.change).toBeUndefined();
  });

  it('selectFile でファイルを選ぶと object URL でプレビューし、file の変更になる', () => {
    const file = png();
    const { result } = renderHook(() => useTagImagePick(null));
    act(() => result.current.selectFile(file));
    expect(result.current.displayUrl).toBe('blob:preview-1');
    expect(result.current.isDirty).toBe(true);
    expect(result.current.change).toEqual({ kind: 'file', file });
  });

  it('SVG は受け付ける（アイコンの作法）', () => {
    const file = new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' });
    const { result } = renderHook(() => useTagImagePick(null));
    act(() => result.current.selectFile(file));
    expect(result.current.error).toBeNull();
    expect(result.current.change).toEqual({ kind: 'file', file });
  });

  it('形式 NG のファイルは error だけ立て、直前の状態を変えない', () => {
    const { result } = renderHook(() => useTagImagePick(INITIAL_URL));
    act(() => result.current.selectFile(new File(['x'], 'a.bmp', { type: 'image/bmp' })));
    expect(result.current.error).not.toBeNull();
    expect(result.current.displayUrl).toBe(INITIAL_URL);
    expect(result.current.change).toBeUndefined();
  });

  it('サイズ超過は error になる', () => {
    const big = { type: 'image/png', name: 'big.png', size: ICON_MAX_BYTES + 1 } as File;
    const { result } = renderHook(() => useTagImagePick(null));
    act(() => result.current.selectFile(big));
    expect(result.current.error).not.toBeNull();
    expect(result.current.change).toBeUndefined();
  });

  it('selectContent は作品のサムネ URL をプレビューし、content の変更になる', () => {
    const { result } = renderHook(() => useTagImagePick(INITIAL_URL));
    act(() => result.current.selectContent(42, '/api/thumb/42'));
    expect(result.current.displayUrl).toBe('/api/thumb/42');
    expect(result.current.isDirty).toBe(true);
    expect(result.current.change).toEqual({
      kind: 'content',
      contentId: 42,
      previewUrl: '/api/thumb/42'
    });
  });

  it('登録済みを clear すると表示なし・clear の変更になる', () => {
    const { result } = renderHook(() => useTagImagePick(INITIAL_URL));
    act(() => result.current.clear());
    expect(result.current.displayUrl).toBeNull();
    expect(result.current.isDirty).toBe(true);
    expect(result.current.change).toEqual({ kind: 'clear' });
  });

  it('初期が空で clear すると未変更へ戻る（外すものが無い）', () => {
    const { result } = renderHook(() => useTagImagePick(null));
    act(() => result.current.selectFile(png()));
    act(() => result.current.clear());
    expect(result.current.isDirty).toBe(false);
    expect(result.current.change).toBeUndefined();
    expect(result.current.displayUrl).toBeNull();
  });

  it('clear の後にファイルを選ぶと file が勝つ。content の後に file でも file が勝つ', () => {
    const file = png();
    const { result } = renderHook(() => useTagImagePick(INITIAL_URL));
    act(() => result.current.clear());
    act(() => result.current.selectContent(1, '/t/1'));
    act(() => result.current.selectFile(file));
    expect(result.current.change).toEqual({ kind: 'file', file });
  });

  it('reset で初期状態へ戻る', () => {
    const { result } = renderHook(() => useTagImagePick(INITIAL_URL));
    act(() => result.current.selectFile(png()));
    act(() => result.current.reset());
    expect(result.current.displayUrl).toBe(INITIAL_URL);
    expect(result.current.change).toBeUndefined();
    expect(result.current.error).toBeNull();
  });

  it('選び直し・clear・アンマウントで object URL を解放する', () => {
    const { result, unmount } = renderHook(() => useTagImagePick(null));
    act(() => result.current.selectFile(png('a.png')));
    act(() => result.current.selectFile(png('b.png')));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
    act(() => result.current.clear());
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-2');
    act(() => result.current.selectFile(png('c.png')));
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-3');
  });

  it('作品を選んだときは object URL を作らない（解放も不要）', () => {
    const { result } = renderHook(() => useTagImagePick(null));
    act(() => result.current.selectContent(5, '/t/5'));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
