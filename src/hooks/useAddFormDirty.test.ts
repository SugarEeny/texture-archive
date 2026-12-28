import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAddFormDirty } from './useAddFormDirty';
import type { FileSlot } from '../utils/fileUtils';
import { createMockCollectedSlotFiles } from '../test-utils/mockFileSlot';

const EMPTY_SLOT: FileSlot = { id: 'main', type: 'main', files: [], label: '', contentTypeId: '' };

const baseForm = {
  title: '',
  score: null as number | null,
  contentTypeId: '',
  maturityRatingId: '',
  platformId: '' as number | '',
  releaseDate: '',
  description: '',
  creators: [] as { id: number | null; name: string; roleId: string }[],
  tags: [] as { id: number | null; name: string; primaryParentTitle?: string | null }[]
};

const baseFiles = { fileSlots: [EMPTY_SLOT] };

describe('useAddFormDirty', () => {
  it('全て初期値なら false', () => {
    const { result } = renderHook(() => useAddFormDirty({ form: baseForm, files: baseFiles }));
    expect(result.current).toBe(false);
  });

  it('title が空白のみなら false', () => {
    const { result } = renderHook(() =>
      useAddFormDirty({ form: { ...baseForm, title: '   ' }, files: baseFiles })
    );
    expect(result.current).toBe(false);
  });

  it('title が入力されたら true', () => {
    const { result } = renderHook(() =>
      useAddFormDirty({ form: { ...baseForm, title: 'テスト' }, files: baseFiles })
    );
    expect(result.current).toBe(true);
  });

  it('score が設定されたら true', () => {
    const { result } = renderHook(() =>
      useAddFormDirty({ form: { ...baseForm, score: 80 }, files: baseFiles })
    );
    expect(result.current).toBe(true);
  });

  it('contentTypeId が設定されたら true', () => {
    const { result } = renderHook(() =>
      useAddFormDirty({ form: { ...baseForm, contentTypeId: 'manga' }, files: baseFiles })
    );
    expect(result.current).toBe(true);
  });

  it('maturityRatingId が設定されたら true', () => {
    const { result } = renderHook(() =>
      useAddFormDirty({ form: { ...baseForm, maturityRatingId: 'r18' }, files: baseFiles })
    );
    expect(result.current).toBe(true);
  });

  it('platformId が設定されたら true', () => {
    const { result } = renderHook(() =>
      useAddFormDirty({ form: { ...baseForm, platformId: 1 }, files: baseFiles })
    );
    expect(result.current).toBe(true);
  });

  it('description に本文があれば true、空白だけなら false', () => {
    expect(
      renderHook(() =>
        useAddFormDirty({ form: { ...baseForm, description: '紹介' }, files: baseFiles })
      ).result.current
    ).toBe(true);
    expect(
      renderHook(() =>
        useAddFormDirty({ form: { ...baseForm, description: ' \n' }, files: baseFiles })
      ).result.current
    ).toBe(false);
  });

  it('releaseDate が設定されたら true', () => {
    const { result } = renderHook(() =>
      useAddFormDirty({ form: { ...baseForm, releaseDate: '2025-01-01' }, files: baseFiles })
    );
    expect(result.current).toBe(true);
  });

  it('creators が追加されたら true', () => {
    const { result } = renderHook(() =>
      useAddFormDirty({
        form: { ...baseForm, creators: [{ id: null, name: '作者', roleId: 'author' }] },
        files: baseFiles
      })
    );
    expect(result.current).toBe(true);
  });

  it('tags が追加されたら true', () => {
    const { result } = renderHook(() =>
      useAddFormDirty({
        form: { ...baseForm, tags: [{ id: null, name: 'タグ' }] },
        files: baseFiles
      })
    );
    expect(result.current).toBe(true);
  });

  it('メインスロットにファイルが追加されたら true', () => {
    const file = new File(['data'], 'test.zip');
    const { result } = renderHook(() =>
      useAddFormDirty({
        form: baseForm,
        files: { fileSlots: [{ ...EMPTY_SLOT, files: [file] }] }
      })
    );
    expect(result.current).toBe(true);
  });

  it('メインスロットが作品ファイル（束）だけを持つ場合も true', () => {
    const { result } = renderHook(() =>
      useAddFormDirty({
        form: baseForm,
        files: { fileSlots: [{ ...EMPTY_SLOT, collectedFiles: createMockCollectedSlotFiles() }] }
      })
    );
    expect(result.current).toBe(true);
  });

  it('バリアントスロットが追加されたら true', () => {
    const variantSlot: FileSlot = {
      id: 'v1',
      type: 'variant',
      files: [],
      label: '',
      contentTypeId: ''
    };
    const { result } = renderHook(() =>
      useAddFormDirty({ form: baseForm, files: { fileSlots: [EMPTY_SLOT, variantSlot] } })
    );
    expect(result.current).toBe(true);
  });

  it('priceInputs が入力されたら true', () => {
    const { result } = renderHook(() =>
      useAddFormDirty({
        form: baseForm,
        files: baseFiles,
        priceInputs: [{ priceType: 'paid', price: 1000, currency: 'JPY' }]
      })
    );
    expect(result.current).toBe(true);
  });

  it('thumbnailBlob が設定されたら true', () => {
    const blob = new Blob(['data'], { type: 'image/jpeg' });
    const { result } = renderHook(() =>
      useAddFormDirty({ form: baseForm, files: baseFiles, thumbnailBlob: blob })
    );
    expect(result.current).toBe(true);
  });

  it('thumbnailBlob が null なら影響なし', () => {
    const { result } = renderHook(() =>
      useAddFormDirty({ form: baseForm, files: baseFiles, thumbnailBlob: null })
    );
    expect(result.current).toBe(false);
  });

  it('extraDirty=true なら true', () => {
    const { result } = renderHook(() =>
      useAddFormDirty({ form: baseForm, files: baseFiles, extraDirty: true })
    );
    expect(result.current).toBe(true);
  });

  it('extraDirty=false なら影響なし', () => {
    const { result } = renderHook(() =>
      useAddFormDirty({ form: baseForm, files: baseFiles, extraDirty: false })
    );
    expect(result.current).toBe(false);
  });
});
