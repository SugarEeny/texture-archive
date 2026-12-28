import { describe, it, expect, vi } from 'vitest';
import { runAddValidation } from './runAddValidation';
import type { FileSlot } from '../../utils/fileUtils';
import { createMockCollectedSlotFiles } from '../../test-utils/mockFileSlot';

const mockFile = new File(['x'], 'a.zip');
const mainWithFile: FileSlot = {
  id: 'main',
  type: 'main',
  files: [mockFile],
  label: '',
  contentTypeId: ''
};
const mainEmpty: FileSlot = { id: 'main', type: 'main', files: [], label: '', contentTypeId: '' };
// 手元ファイルは無いが採録の作品ファイル（束）だけを持つ main スロット
const mainWithCollectedFiles: FileSlot = {
  id: 'main',
  type: 'main',
  files: [],
  label: '',
  contentTypeId: '',
  collectedFiles: createMockCollectedSlotFiles()
};
const variantWithFile: FileSlot = {
  id: 'v1',
  type: 'variant',
  files: [mockFile],
  label: '',
  contentTypeId: 'manga'
};
const variantEmpty: FileSlot = {
  id: 'v1',
  type: 'variant',
  files: [],
  label: '',
  contentTypeId: 'manga'
};
const variantNoType: FileSlot = {
  id: 'v1',
  type: 'variant',
  files: [mockFile],
  label: '',
  contentTypeId: ''
};

const makeSetters = () => ({
  setFormErrors: vi.fn(),
  setError: vi.fn(),
  setVariantErrors: vi.fn(),
  onValidationError: vi.fn(),
  onSlotError: vi.fn()
});

const validBase = {
  title: 'テスト',
  contentTypeId: 'manga',
  extraErrors: {} as Record<string, string>,
  requireMainSlot: true,
  fileSlots: [mainWithFile]
};

describe('runAddValidation', () => {
  it('全て正常なら true を返す', () => {
    const s = makeSetters();
    const result = runAddValidation({ ...validBase, ...s });
    expect(result).toBe(true);
  });

  it('title が空なら false', () => {
    const s = makeSetters();
    const result = runAddValidation({ ...validBase, title: '', ...s });
    expect(result).toBe(false);
    expect(s.setFormErrors).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'タイトルは必須です' })
    );
  });

  it('contentTypeId が空なら false', () => {
    const s = makeSetters();
    const result = runAddValidation({ ...validBase, contentTypeId: '', ...s });
    expect(result).toBe(false);
    expect(s.setFormErrors).toHaveBeenCalledWith(
      expect.objectContaining({ category: '作品形式を選択してください' })
    );
  });

  it('extraErrors がある場合も false + setFormErrors に含まれる', () => {
    const s = makeSetters();
    const extraErrors = { publisher: 'サークル / パブリッシャーは必須です' };
    const result = runAddValidation({ ...validBase, extraErrors, ...s });
    expect(result).toBe(false);
    expect(s.setFormErrors).toHaveBeenCalledWith(
      expect.objectContaining({ publisher: 'サークル / パブリッシャーは必須です' })
    );
  });

  it('フォームエラー時に setError と onValidationError を呼ぶ', () => {
    const s = makeSetters();
    runAddValidation({ ...validBase, title: '', ...s });
    expect(s.setError).toHaveBeenCalledWith(
      '入力内容に不備があります。赤枠の項目を確認してください。'
    );
    expect(s.onValidationError).toHaveBeenCalled();
  });

  it('requireMainSlot=true でメインファイルなし → false', () => {
    const s = makeSetters();
    const result = runAddValidation({ ...validBase, fileSlots: [mainEmpty], ...s });
    expect(result).toBe(false);
    expect(s.setError).toHaveBeenCalledWith('ファイルをアップロードしてください');
  });

  it('main が作品ファイル（束）だけを持つ場合も pass（手元ファイルが無くても中身あり扱い）', () => {
    const s = makeSetters();
    const result = runAddValidation({
      ...validBase,
      fileSlots: [mainWithCollectedFiles],
      ...s
    });
    expect(result).toBe(true);
  });

  it('requireMainSlot=false ならメインファイルなしでも pass', () => {
    const s = makeSetters();
    const result = runAddValidation({
      ...validBase,
      requireMainSlot: false,
      fileSlots: [mainEmpty],
      ...s
    });
    expect(result).toBe(true);
  });

  it('作品形式が article ならメインファイルなしでも pass（requireMainSlot=true のまま）', () => {
    const s = makeSetters();
    const result = runAddValidation({
      ...validBase,
      contentTypeId: 'article',
      fileSlots: [mainEmpty],
      ...s
    });
    expect(result).toBe(true);
  });

  it('作品形式が article でも空の variant は弾く', () => {
    const s = makeSetters();
    const result = runAddValidation({
      ...validBase,
      contentTypeId: 'article',
      fileSlots: [mainEmpty, variantEmpty],
      ...s
    });
    expect(result).toBe(false);
  });

  it('空の variant スロットがある場合 false + setVariantErrors は空集合でない', () => {
    const s = makeSetters();
    const result = runAddValidation({
      ...validBase,
      fileSlots: [mainWithFile, variantEmpty],
      ...s
    });
    expect(result).toBe(false);
    expect(s.onValidationError).toHaveBeenCalled();
  });

  it('contentTypeId 未選択の variant で setVariantErrors が呼ばれる', () => {
    const s = makeSetters();
    runAddValidation({ ...validBase, fileSlots: [mainWithFile, variantNoType], ...s });
    expect(s.setVariantErrors).toHaveBeenCalledWith(new Set(['v1']));
  });

  it('スロットエラー時に onSlotError が slotId で呼ばれる', () => {
    const s = makeSetters();
    runAddValidation({ ...validBase, fileSlots: [mainEmpty], ...s });
    expect(s.onSlotError).toHaveBeenCalledWith('main');
  });

  it('バリアントが有効なら true', () => {
    const s = makeSetters();
    const result = runAddValidation({
      ...validBase,
      fileSlots: [mainWithFile, variantWithFile],
      ...s
    });
    expect(result).toBe(true);
  });
});
