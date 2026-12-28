import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useEditPageBase } from './useEditPageBase';
import { registerModal } from '../../utils/modalHistoryStack';

vi.mock('./submitEditContent', () => ({
  submitEditContent: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('./runEditOpenConfirm', () => ({
  runEditOpenConfirm: vi.fn()
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('../useUploadQueue', () => ({
  useUploadQueue: () => ({ enqueueUpload: vi.fn() })
}));

function makeForm(overrides: Record<string, unknown> = {}) {
  return {
    content: { id: 1, thumbnailUrl: 'http://example.com/thumb.jpg' },
    initialValues: {
      title: 'タイトル',
      releaseDate: '',
      publisherName: 'パブリッシャー',
      seriesName: '',
      tags: [],
      creators: []
    },
    title: 'タイトル',
    score: null,
    contentTypeId: 'manga',
    maturityRatingId: 'all',
    platformId: 1 as number | '',
    externalId: '',
    url: '',
    description: '',
    releaseDate: '2024-01-01',
    creators: [],
    tags: [],
    setIsSubmitting: vi.fn(),
    setError: vi.fn(),
    setFormErrors: vi.fn(),
    ...overrides
  };
}

function makeSlots(overrides: Record<string, unknown> = {}) {
  return {
    existingSlots: [
      {
        id: 'slot-1',
        kind: 'main',
        contentId: null,
        label: null,
        markedForDeletion: false,
        contentTypeId: null,
        maturityRatingId: null,
        creators: [],
        tags: []
      }
    ],
    allNewFileSlots: [],
    deletedVariantIds: [] as number[],
    hasDeletedExistingFiles: false,
    selectedVariantFileSlot: null,
    setSelectedSlotId: vi.fn(),
    ...overrides
  };
}

describe('useEditPageBase', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('初期 thumbnailPreview は form.content.thumbnailUrl', () => {
    const { result } = renderHook(() =>
      useEditPageBase({
        form: makeForm(),
        slots: makeSlots(),
        extraValidation: () => ({ ok: true }),
        buildPlatformSection: () => ({})
      })
    );
    expect(result.current.thumbnailPreview).toBe('http://example.com/thumb.jpg');
  });

  it('setThumbnail で thumbnailPreview が更新される', () => {
    const { result } = renderHook(() =>
      useEditPageBase({
        form: makeForm(),
        slots: makeSlots(),
        extraValidation: () => ({ ok: true }),
        buildPlatformSection: () => ({})
      })
    );
    const file = new File([''], 'thumb.jpg');
    act(() => result.current.setThumbnail(file, 'blob:http://localhost/new'));
    expect(result.current.thumbnailPreview).toBe('blob:http://localhost/new');
  });

  it('clearThumbnail で thumbnailPreview が空になる', () => {
    const { result } = renderHook(() =>
      useEditPageBase({
        form: makeForm(),
        slots: makeSlots(),
        extraValidation: () => ({ ok: true }),
        buildPlatformSection: () => ({})
      })
    );
    act(() => result.current.clearThumbnail());
    expect(result.current.thumbnailPreview).toBe('');
  });

  it('thumbnailModified: 初期値と変わっていなければ false', () => {
    const { result } = renderHook(() =>
      useEditPageBase({
        form: makeForm(),
        slots: makeSlots(),
        extraValidation: () => ({ ok: true }),
        buildPlatformSection: () => ({})
      })
    );
    expect(result.current.thumbnailModified).toBe(false);
  });

  it('resetThumbnail で元の thumbnailUrl に戻る', () => {
    const { result } = renderHook(() =>
      useEditPageBase({
        form: makeForm(),
        slots: makeSlots(),
        extraValidation: () => ({ ok: true }),
        buildPlatformSection: () => ({})
      })
    );
    act(() => result.current.setThumbnail(new File([''], 'new.jpg'), 'blob:new'));
    act(() => result.current.resetThumbnail());
    expect(result.current.thumbnailPreview).toBe('http://example.com/thumb.jpg');
  });

  describe('保存時の thumbnailCleared', () => {
    async function confirmAndGetCleared(
      form: ReturnType<typeof makeForm>,
      act1?: (r: ReturnType<typeof useEditPageBase>) => void
    ) {
      const { submitEditContent } = await import('./submitEditContent');
      vi.mocked(submitEditContent).mockReset();
      vi.mocked(submitEditContent).mockResolvedValue(undefined);
      const { result } = renderHook(() =>
        useEditPageBase({
          form,
          slots: makeSlots(),
          extraValidation: () => ({ ok: true as const }),
          buildPlatformSection: () => ({})
        })
      );
      if (act1) act(() => act1(result.current));
      await act(async () => {
        await result.current.handleConfirmed();
      });
      return vi.mocked(submitEditContent).mock.calls[0][0].thumbnailCleared;
    }

    it('元のサムネを削除したら true', async () => {
      expect(await confirmAndGetCleared(makeForm(), (r) => r.clearThumbnail())).toBe(true);
    });

    it('触っていなければ false', async () => {
      expect(await confirmAndGetCleared(makeForm())).toBe(false);
    });

    // 元から無いなら消すものが無い
    it('元のサムネが無ければ削除しても false', async () => {
      const form = makeForm({ content: { id: 1, thumbnailUrl: null } });
      expect(await confirmAndGetCleared(form, (r) => r.clearThumbnail())).toBe(false);
    });
  });

  it('handleOpenConfirm は runEditOpenConfirm を呼ぶ', async () => {
    const { runEditOpenConfirm } = vi.mocked(await import('./runEditOpenConfirm'));
    runEditOpenConfirm.mockImplementation(() => {});
    const { result } = renderHook(() =>
      useEditPageBase({
        form: makeForm(),
        slots: makeSlots(),
        extraValidation: () => ({ ok: true }),
        buildPlatformSection: () => ({})
      })
    );
    act(() => result.current.handleOpenConfirm());
    expect(runEditOpenConfirm).toHaveBeenCalled();
  });

  // 確認ダイアログを閉じた直後に保存が navigate する。先に遷移すると巻き戻しの go が遷移先を打ち消す
  it('handleConfirmed は確認ダイアログの履歴を巻き戻してから保存（遷移）に進む', async () => {
    window.history.pushState({}, '');
    const { submitEditContent } = await import('./submitEditContent');
    const depthAtSubmit: number[] = [];
    vi.mocked(submitEditContent).mockReset();
    vi.mocked(submitEditContent).mockImplementation(async () => {
      depthAtSubmit.push(
        (window.history.state as { __modalDepth?: number } | null)?.__modalDepth ?? 0
      );
    });
    const { result } = renderHook(() =>
      useEditPageBase({
        form: makeForm(),
        slots: makeSlots(),
        extraValidation: () => ({ ok: true as const }),
        buildPlatformSection: () => ({})
      })
    );
    // 確認ダイアログ（UnifiedModal）が開いた状態を履歴スタックに作る
    registerModal(() => undefined);
    expect(window.history.state).toEqual(expect.objectContaining({ __modalDepth: 1 }));

    await act(async () => {
      await result.current.handleConfirmed();
    });

    expect(depthAtSubmit).toEqual([0]);
  });

  // 保存後の副作用の登録口。submitEditContent が navigate の前に呼ぶ
  describe('setAfterSave', () => {
    async function confirmWith(fn: ((id: number) => Promise<void>) | null) {
      const { submitEditContent } = await import('./submitEditContent');
      vi.mocked(submitEditContent).mockClear();
      const { result } = renderHook(() =>
        useEditPageBase({
          form: makeForm(),
          slots: makeSlots(),
          extraValidation: () => ({ ok: true as const }),
          buildPlatformSection: () => ({})
        })
      );
      act(() => result.current.setAfterSave(fn));
      await act(async () => {
        await result.current.handleConfirmed();
      });
      const call = vi.mocked(submitEditContent).mock.calls[0]?.[0];
      expect(call?.afterSave).toEqual(expect.any(Function));
      return call!.afterSave!;
    }

    it('登録した関数が submitEditContent の afterSave から contentId で呼ばれる', async () => {
      const fn = vi.fn().mockResolvedValue(undefined);
      const afterSave = await confirmWith(fn);
      await afterSave(1);
      expect(fn).toHaveBeenCalledWith(1);
    });

    // 続けて保存しても前の採録の鍵で attach しない
    it('一回きり: 取り出したあとは二度目に呼ばれない', async () => {
      const fn = vi.fn().mockResolvedValue(undefined);
      const afterSave = await confirmWith(fn);
      await afterSave(1);
      await afterSave(1);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('登録が無ければ何もしない', async () => {
      const afterSave = await confirmWith(null);
      await expect(afterSave(1)).resolves.toBeUndefined();
    });
  });

  // enqueue の前の処理（記事の保存）の登録口。afterSave と違って一回きりではない
  describe('setBeforeEnqueue', () => {
    async function setup(form = makeForm()) {
      const { submitEditContent } = await import('./submitEditContent');
      vi.mocked(submitEditContent).mockClear();
      const { result } = renderHook(() =>
        useEditPageBase({
          form,
          slots: makeSlots(),
          extraValidation: () => ({ ok: true as const }),
          buildPlatformSection: () => ({})
        })
      );
      const confirm = () =>
        act(async () => {
          await result.current.handleConfirmed();
        });
      const lastCall = () => vi.mocked(submitEditContent).mock.calls.at(-1)![0];
      return { result, confirm, lastCall, submitEditContent };
    }

    it('登録した関数が submitEditContent の beforeEnqueue から contentId で呼ばれ、2 度目の確定でも残る', async () => {
      const { result, confirm, lastCall } = await setup();
      const fn = vi.fn().mockResolvedValue(undefined);
      act(() => result.current.setBeforeEnqueue(fn));
      await confirm();
      await lastCall().beforeEnqueue!({ contentId: 1 });
      await confirm();
      await lastCall().beforeEnqueue!({ contentId: 1 });
      expect(fn).toHaveBeenCalledTimes(2);
      expect(fn).toHaveBeenCalledWith({ contentId: 1 });
    });

    it('null で解除すると何も呼ばない', async () => {
      const { result, confirm, lastCall } = await setup();
      const fn = vi.fn();
      act(() => result.current.setBeforeEnqueue(fn));
      act(() => result.current.setBeforeEnqueue(null));
      await confirm();
      await expect(lastCall().beforeEnqueue!({ contentId: 1 })).resolves.toBeUndefined();
      expect(fn).not.toHaveBeenCalled();
    });

    it('submitEditContent が beforeEnqueue の例外で落ちたら form.setError に落ちる', async () => {
      const form = makeForm();
      const { confirm, submitEditContent } = await setup(form);
      vi.mocked(submitEditContent).mockRejectedValueOnce(new Error('記事を保存できません'));
      await confirm();
      expect(form.setError).toHaveBeenCalledWith('記事を保存できません');
      expect(form.setIsSubmitting).toHaveBeenLastCalledWith(false);
    });
  });
});
