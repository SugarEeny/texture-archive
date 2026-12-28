import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePageAttributeDraft } from './usePageAttributeDraft';
import type { PageAttribute } from '../../types/pageAttribute';

function makeAttr(page: number, overrides: Partial<PageAttribute> = {}): PageAttribute {
  return { page, type: null, doublePage: null, bookmark: null, ...overrides };
}

describe('usePageAttributeDraft', () => {
  it('open 時に DB 行（value）から初期化される', () => {
    const { result } = renderHook(() =>
      usePageAttributeDraft({
        open: true,
        value: makeAttr(5, { type: 'FrontCover', doublePage: true, bookmark: '第1話' })
      })
    );
    expect(result.current.attr).toEqual({
      type: 'FrontCover',
      doublePage: true,
      bookmark: '第1話'
    });
    expect(result.current.isModified).toBe(false);
  });

  it('value が無ければ既定値（null / null / 空文字）で初期化される', () => {
    const { result } = renderHook(() => usePageAttributeDraft({ open: true, value: undefined }));
    expect(result.current.attr).toEqual({ type: null, doublePage: null, bookmark: '' });
  });

  it('setAttr で部分更新すると isModified が true になる', () => {
    const { result } = renderHook(() =>
      usePageAttributeDraft({ open: true, value: makeAttr(5, { type: 'Story' }) })
    );
    expect(result.current.isModified).toBe(false);
    act(() => result.current.setAttr({ type: 'Advertisement' }));
    expect(result.current.attr.type).toBe('Advertisement');
    expect(result.current.isModified).toBe(true);
  });

  it('bookmark は trim して比較する（空白だけの変更は未変更扱い）', () => {
    const { result } = renderHook(() =>
      usePageAttributeDraft({ open: true, value: makeAttr(5, { bookmark: null }) })
    );
    act(() => result.current.setAttr({ bookmark: '  ' }));
    expect(result.current.isModified).toBe(false);
  });

  it('reset で初期値に戻る', () => {
    const { result } = renderHook(() =>
      usePageAttributeDraft({
        open: true,
        value: makeAttr(5, { type: 'Story', doublePage: null, bookmark: null })
      })
    );
    act(() => {
      result.current.setAttr({ type: 'Advertisement', doublePage: true, bookmark: '第1話' });
    });
    expect(result.current.isModified).toBe(true);

    act(() => result.current.reset());
    expect(result.current.attr).toEqual({ type: 'Story', doublePage: null, bookmark: '' });
    expect(result.current.isModified).toBe(false);
  });

  it('閉じている間の value 差し替えには同期せず、再 open で最新へ揃う', () => {
    const { result, rerender } = renderHook(
      (props: { open: boolean; value?: PageAttribute }) => usePageAttributeDraft(props),
      { initialProps: { open: true, value: makeAttr(5, { type: 'Story' }) } }
    );
    expect(result.current.attr.type).toBe('Story');

    act(() => result.current.setAttr({ type: 'Advertisement' }));
    expect(result.current.attr.type).toBe('Advertisement');

    // close のあいだに value が変わる（別ページを開く準備）
    rerender({ open: false, value: makeAttr(6, { type: 'FrontCover' }) });
    expect(result.current.attr.type).toBe('Advertisement');

    rerender({ open: true, value: makeAttr(6, { type: 'FrontCover' }) });
    expect(result.current.attr.type).toBe('FrontCover');
    expect(result.current.isModified).toBe(false);
  });
});
