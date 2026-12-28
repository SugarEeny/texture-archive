import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { createElement, type ReactNode } from 'react';
import {
  createMockContentDetail,
  createMockContentDetailFile,
  createMockContentDetailVariant
} from '../test-utils/mockContentDetail';
import { useVariantSelection } from './useVariantSelection';

const mainFiles = [createMockContentDetailFile({ fileIndex: 0, fileName: 'content.cbz' })];
const variantFiles = [createMockContentDetailFile({ fileIndex: 0, fileName: '本編.pdf' })];

const content = createMockContentDetail({
  id: 1,
  contentTypeId: 'manga',
  files: mainFiles,
  progress: [{ fileIndex: 0, position: 5, isFinished: false }],
  childVariants: [
    createMockContentDetailVariant({
      id: 2,
      label: 'PDF版',
      contentTypeId: 'novel',
      files: variantFiles
    })
  ]
});

function wrapperFor(initial: string) {
  return ({ children }: { children: ReactNode }) =>
    createElement(MemoryRouter, { initialEntries: [initial] }, children);
}

describe('useVariantSelection', () => {
  it('?variant が無ければ本体を選ぶ', () => {
    const { result } = renderHook(() => useVariantSelection(content), {
      wrapper: wrapperFor('/contents/1')
    });

    expect(result.current.selectedId).toBe(1);
    expect(result.current.activeFiles).toEqual(mainFiles);
    expect(result.current.activeContentTypeId).toBe('manga');
  });

  it('?variant で指定したバリアントの実体に切り替える', () => {
    const { result } = renderHook(() => useVariantSelection(content), {
      wrapper: wrapperFor('/contents/1?variant=2')
    });

    expect(result.current.selectedId).toBe(2);
    expect(result.current.activeFiles).toEqual(variantFiles);
    expect(result.current.activeContentTypeId).toBe('novel');
  });

  it('バリアント選択中は親の進捗を出さない', () => {
    // childVariants は進捗を持たないので、親の進捗を流用すると別物を指してしまう
    const { result } = renderHook(() => useVariantSelection(content), {
      wrapper: wrapperFor('/contents/1?variant=2')
    });

    expect(result.current.activeProgress).toEqual([]);
  });

  it('本体選択時は親の進捗をそのまま出す', () => {
    const { result } = renderHook(() => useVariantSelection(content), {
      wrapper: wrapperFor('/contents/1')
    });

    expect(result.current.activeProgress).toEqual(content.progress);
  });

  it('存在しない ?variant は本体にフォールバックする', () => {
    const { result } = renderHook(() => useVariantSelection(content), {
      wrapper: wrapperFor('/contents/1?variant=999')
    });

    expect(result.current.selectedId).toBe(1);
  });

  it('選び直すと ?variant が変わる', () => {
    const { result } = renderHook(() => useVariantSelection(content), {
      wrapper: wrapperFor('/contents/1')
    });

    act(() => result.current.select(2));

    expect(result.current.selectedId).toBe(2);
  });

  it('本体に戻すと ?variant を落とす', () => {
    const { result } = renderHook(() => useVariantSelection(content), {
      wrapper: wrapperFor('/contents/1?variant=2')
    });

    act(() => result.current.select(1));

    expect(result.current.selectedId).toBe(1);
  });

  it('バリアントが無ければ切替 UI を出さない', () => {
    const solo = createMockContentDetail({ id: 1, files: mainFiles });
    const { result } = renderHook(() => useVariantSelection(solo), {
      wrapper: wrapperFor('/contents/1')
    });

    expect(result.current.hasVariants).toBe(false);
  });
});
