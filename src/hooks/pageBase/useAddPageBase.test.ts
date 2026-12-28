import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useAddPageBase } from './useAddPageBase';
import type { FileSlot } from '../../utils/fileUtils';

vi.mock('./fetchPreviewBlob', () => ({
  fetchPreviewBlob: vi.fn().mockResolvedValue(null)
}));

function makeForm(overrides: Record<string, unknown> = {}) {
  return {
    title: 'テストタイトル',
    validate: vi.fn().mockReturnValue(true),
    handleSubmit: vi.fn(),
    resetForm: vi.fn(),
    setError: vi.fn(),
    ...overrides
  };
}

function makeSlot(id = 'main', type: 'main' | 'variant' = 'main'): FileSlot {
  return { id, type, files: [], label: '', contentTypeId: '' };
}

function makeFiles(overrides: Record<string, unknown> = {}) {
  return {
    fileSlots: [makeSlot()],
    selectedSlotId: 'main',
    setSelectedSlotId: vi.fn(),
    clearSlotFiles: vi.fn(),
    resetSlots: vi.fn(),
    ...overrides
  };
}

describe('useAddPageBase', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('successMessage は 5 秒後に null になる', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useAddPageBase({ form: makeForm(), files: makeFiles(), withPriceInputs: false })
    );
    act(() => result.current.setSuccessMessage('追加しました'));
    expect(result.current.successMessage).toBe('追加しました');
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.successMessage).toBeNull();
    vi.useRealTimers();
  });

  it('handleOpenConfirm: validate が true なら isConfirmOpen が true になる', () => {
    const form = makeForm({ validate: vi.fn().mockReturnValue(true) });
    const { result } = renderHook(() =>
      useAddPageBase({ form, files: makeFiles(), withPriceInputs: false })
    );
    act(() => result.current.handleOpenConfirm(() => {}));
    expect(result.current.isConfirmOpen).toBe(true);
  });

  it('handleOpenConfirm: validate が false なら isConfirmOpen が false のまま', () => {
    const form = makeForm({ validate: vi.fn().mockReturnValue(false) });
    const { result } = renderHook(() =>
      useAddPageBase({ form, files: makeFiles(), withPriceInputs: false })
    );
    act(() => result.current.handleOpenConfirm(() => {}));
    expect(result.current.isConfirmOpen).toBe(false);
  });

  it('withPriceInputs=true のとき handleConfirmed は handleSubmit を 5 引数で呼ぶ', async () => {
    const { fetchPreviewBlob } = await import('./fetchPreviewBlob');
    vi.mocked(fetchPreviewBlob).mockResolvedValue(null);
    const handleSubmit = vi.fn();
    const form = makeForm({ handleSubmit });
    const files = makeFiles();
    const { result } = renderHook(() => useAddPageBase({ form, files, withPriceInputs: true }));
    await act(async () => {
      await result.current.handleConfirmed();
    });
    expect(handleSubmit).toHaveBeenCalledWith(
      files.fileSlots,
      undefined,
      null,
      expect.any(Function),
      []
    );
  });

  it('withPriceInputs=false のとき handleConfirmed は handleSubmit を 4 引数で呼ぶ', async () => {
    const { fetchPreviewBlob } = await import('./fetchPreviewBlob');
    vi.mocked(fetchPreviewBlob).mockResolvedValue(null);
    const handleSubmit = vi.fn();
    const form = makeForm({ handleSubmit });
    const files = makeFiles();
    const { result } = renderHook(() => useAddPageBase({ form, files, withPriceInputs: false }));
    await act(async () => {
      await result.current.handleConfirmed();
    });
    expect(handleSubmit).toHaveBeenCalledWith(
      files.fileSlots,
      undefined,
      null,
      expect.any(Function)
    );
    expect(handleSubmit.mock.calls[0]).toHaveLength(4);
  });

  it('setBeforeEnqueue で登録すると handleSubmit の末尾の引数に渡る（未登録・null なら従来の形）', async () => {
    const { fetchPreviewBlob } = await import('./fetchPreviewBlob');
    vi.mocked(fetchPreviewBlob).mockResolvedValue(null);
    const handleSubmit = vi.fn();
    const form = makeForm({ handleSubmit });
    const files = makeFiles();
    const { result } = renderHook(() => useAddPageBase({ form, files, withPriceInputs: false }));
    const fn = vi.fn();
    act(() => result.current.setBeforeEnqueue(fn));
    await act(async () => {
      await result.current.handleConfirmed();
    });
    expect(handleSubmit).toHaveBeenLastCalledWith(
      files.fileSlots,
      undefined,
      null,
      expect.any(Function),
      undefined,
      fn
    );
    // 一回きりではない（続けて保存しても登録は残る）
    await act(async () => {
      await result.current.handleConfirmed();
    });
    expect(handleSubmit.mock.calls[1][5]).toBe(fn);
    act(() => result.current.setBeforeEnqueue(null));
    await act(async () => {
      await result.current.handleConfirmed();
    });
    expect(handleSubmit.mock.calls[2]).toHaveLength(4);
  });

  it('handleConfirmed: メインスロットの thumbnailPreview から blob を取得して submit へ渡す', async () => {
    const { fetchPreviewBlob } = await import('./fetchPreviewBlob');
    const mockBlob = new Blob(['img']);
    vi.mocked(fetchPreviewBlob).mockResolvedValue(mockBlob);
    const handleSubmit = vi.fn();
    const form = makeForm({ handleSubmit });
    const mainSlot: FileSlot = {
      ...makeSlot(),
      thumbnailPreview: 'blob:http://localhost/thumb'
    };
    const files = makeFiles({ fileSlots: [mainSlot] });
    const { result } = renderHook(() => useAddPageBase({ form, files, withPriceInputs: false }));
    await act(async () => {
      await result.current.handleConfirmed();
    });
    expect(fetchPreviewBlob).toHaveBeenCalledWith('blob:http://localhost/thumb');
    expect(handleSubmit).toHaveBeenCalledWith(
      files.fileSlots,
      undefined,
      mockBlob,
      expect.any(Function)
    );
  });

  it('handleClearFiles: clearSlotFiles が呼ばれる', () => {
    const clearSlotFiles = vi.fn();
    const files = makeFiles({ clearSlotFiles });
    const { result } = renderHook(() =>
      useAddPageBase({ form: makeForm(), files, withPriceInputs: false })
    );
    act(() => result.current.handleClearFiles('main'));
    expect(clearSlotFiles).toHaveBeenCalledWith('main');
  });

  it('selectedSlot は selectedSlotId に対応するスロットを返す', () => {
    const mainSlot = makeSlot('main');
    const varSlot = makeSlot('v1', 'variant');
    const files = makeFiles({ fileSlots: [mainSlot, varSlot], selectedSlotId: 'v1' });
    const { result } = renderHook(() =>
      useAddPageBase({ form: makeForm(), files, withPriceInputs: false })
    );
    expect(result.current.selectedSlot.id).toBe('v1');
  });

  // 保存後の副作用（採録の attach → 記事）。form.handleSubmit が onSuccess(id) を呼ぶ想定
  describe('setAfterCreate', () => {
    /** handleSubmit が成功して onSuccess(7) を呼ぶフォーム */
    function makeSucceedingForm() {
      return makeForm({
        handleSubmit: vi.fn(
          async (
            _slots: FileSlot[],
            _onErr?: () => void,
            _blob?: Blob | null,
            onSuccess?: (id: number) => void | Promise<void>
          ) => {
            await onSuccess?.(7);
          }
        )
      });
    }

    // Shell の候補ランキングはこの値の変化で取り直す（保存で作られた作者 / サークルを既存扱いにするため）
    it('保存が成功するたびに savedCount が増える', async () => {
      const { result } = renderHook(() =>
        useAddPageBase({ form: makeSucceedingForm(), files: makeFiles(), withPriceInputs: false })
      );
      expect(result.current.savedCount).toBe(0);

      await act(async () => {
        await result.current.handleConfirmed();
      });
      expect(result.current.savedCount).toBe(1);

      await act(async () => {
        await result.current.handleConfirmed();
      });
      expect(result.current.savedCount).toBe(2);
    });

    it('登録した関数が作成された作品の id で呼ばれる', async () => {
      const form = makeSucceedingForm();
      const afterCreate = vi.fn().mockResolvedValue(undefined);
      const { result } = renderHook(() =>
        useAddPageBase({ form, files: makeFiles(), withPriceInputs: false })
      );
      act(() => result.current.setAfterCreate(afterCreate));

      await act(async () => {
        await result.current.handleConfirmed();
      });

      expect(afterCreate).toHaveBeenCalledWith(7);
      expect(form.resetForm).toHaveBeenCalled();
      expect(result.current.successMessage).toBe('「テストタイトル」をキューに追加しました');
    });

    // 作品は保存済みなので、フォームは片付けて成功は伝える。失敗は可視の文言で残す
    it('reject しても resetForm と成功メッセージは出て、setError に文言が入る', async () => {
      const form = makeSucceedingForm();
      const { result } = renderHook(() =>
        useAddPageBase({ form, files: makeFiles(), withPriceInputs: false })
      );
      act(() =>
        result.current.setAfterCreate(vi.fn().mockRejectedValue(new Error('紐付けに失敗')))
      );

      await act(async () => {
        await result.current.handleConfirmed();
      });

      expect(form.resetForm).toHaveBeenCalled();
      expect(result.current.successMessage).toBe('「テストタイトル」をキューに追加しました');
      // resetForm（setError(null) を含む）の後で出す。順序が逆だと消える
      const calls = (form.setError as ReturnType<typeof vi.fn>).mock.calls;
      expect(calls[calls.length - 1]).toEqual(['紐付けに失敗']);
    });

    it('一回きりで、2 回目の作成では呼ばれない', async () => {
      const form = makeSucceedingForm();
      const afterCreate = vi.fn().mockResolvedValue(undefined);
      const { result } = renderHook(() =>
        useAddPageBase({ form, files: makeFiles(), withPriceInputs: false })
      );
      act(() => result.current.setAfterCreate(afterCreate));

      await act(async () => {
        await result.current.handleConfirmed();
      });
      await act(async () => {
        await result.current.handleConfirmed();
      });

      expect(afterCreate).toHaveBeenCalledTimes(1);
    });
  });
});
