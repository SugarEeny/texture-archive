import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAutoTitleFromFileName } from './useAutoTitleFromFileName';

describe('useAutoTitleFromFileName', () => {
  it('ファイル名あり・タイトル空 → 拡張子除去名で setTitle が呼ばれる', () => {
    const setTitle = vi.fn();
    renderHook(() => useAutoTitleFromFileName('作品.zip', '', setTitle));
    expect(setTitle).toHaveBeenCalledWith('作品');
  });

  it('ファイル名あり・タイトル非空 → setTitle は呼ばれない', () => {
    const setTitle = vi.fn();
    renderHook(() => useAutoTitleFromFileName('作品.zip', '既存タイトル', setTitle));
    expect(setTitle).not.toHaveBeenCalled();
  });

  it('ファイル名が undefined → setTitle は呼ばれない', () => {
    const setTitle = vi.fn();
    renderHook(() => useAutoTitleFromFileName(undefined, '', setTitle));
    expect(setTitle).not.toHaveBeenCalled();
  });

  it('rerender でファイル名が変化し、タイトルが空 → 新しい名で setTitle が呼ばれる', () => {
    const setTitle = vi.fn();
    const { rerender } = renderHook(
      ({ fileName, title }: { fileName: string | undefined; title: string }) =>
        useAutoTitleFromFileName(fileName, title, setTitle),
      { initialProps: { fileName: '最初.zip', title: '' } }
    );
    expect(setTitle).toHaveBeenCalledWith('最初');

    setTitle.mockClear();
    rerender({ fileName: '次の作品.cbz', title: '' });
    expect(setTitle).toHaveBeenCalledWith('次の作品');
  });

  it('ファイル名が同じまま・タイトルを空にしても再発火しない', () => {
    const setTitle = vi.fn();
    const { rerender } = renderHook(
      ({ fileName, title }: { fileName: string | undefined; title: string }) =>
        useAutoTitleFromFileName(fileName, title, setTitle),
      { initialProps: { fileName: '作品.zip', title: '入力済み' } }
    );
    expect(setTitle).not.toHaveBeenCalled();

    setTitle.mockClear();
    // タイトルをクリアしてもファイル名が変わらないので再発火しない
    rerender({ fileName: '作品.zip', title: '' });
    expect(setTitle).not.toHaveBeenCalled();
  });
});
