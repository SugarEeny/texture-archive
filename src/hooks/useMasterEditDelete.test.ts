import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useMasterEditDelete } from './useMasterEditDelete';
import { ApiError } from '@/services/apiFetch';

interface Item {
  id: number;
  name: string;
  usageCount: number;
}

const A: Item = { id: 1, name: 'A', usageCount: 0 };
const B: Item = { id: 2, name: 'B', usageCount: 5 };

type Options = Parameters<typeof useMasterEditDelete<Item>>[0];

function setup(overrides: Partial<Options> = {}) {
  const deleteFn = vi.fn<(item: Item) => Promise<unknown>>().mockResolvedValue(undefined);
  const hook = renderHook(() => useMasterEditDelete<Item>({ deleteFn, ...overrides }));
  return { ...hook, deleteFn };
}

/** DeleteConfirmDialog の「削除する」と同じ順（onConfirm → onOpenChange(false)）で押す */
async function confirmLikeDialog(result: ReturnType<typeof setup>['result']) {
  await act(async () => {
    const pending = result.current.deleteConfirm.onConfirm();
    result.current.deleteConfirm.onOpenChange(false);
    await pending;
  });
}

describe('useMasterEditDelete', () => {
  it('初期状態は編集も削除確認も無い', () => {
    const { result } = setup();
    expect(result.current.editTarget).toBeNull();
    expect(result.current.deleteTarget).toBeNull();
    expect(result.current.editActions).toBeUndefined();
    expect(result.current.deleteConfirm.open).toBe(false);
  });

  describe('編集', () => {
    it('openEdit で編集対象が入り、closeEdit で外れる', () => {
      const { result } = setup();
      act(() => result.current.openEdit(A));
      expect(result.current.editTarget).toBe(A);
      act(() => result.current.closeEdit());
      expect(result.current.editTarget).toBeNull();
      expect(result.current.editActions).toBeUndefined();
    });

    // Row 部品（memo）へ渡す。参照が変わると全行が再描画される
    it('openEdit / closeEdit の参照は、状態が変わっても再レンダーしても変わらない', async () => {
      const { result, rerender } = setup({ deleteFn: vi.fn().mockRejectedValue(new Error('x')) });
      const { openEdit, closeEdit } = result.current;
      act(() => result.current.openEdit(A));
      act(() => result.current.editActions?.delete?.onDelete());
      // 失敗（error の更新）まで通して、状態が動いた後も同じ参照であること
      await confirmLikeDialog(result);
      rerender();
      expect(result.current.openEdit).toBe(openEdit);
      expect(result.current.closeEdit).toBe(closeEdit);
    });

    it('編集中は削除を持つ actions が組み立てられる（menu が無ければ直置き削除になる）', () => {
      const { result } = setup();
      act(() => result.current.openEdit(A));
      expect(result.current.editActions?.delete).toBeDefined();
      expect(result.current.editActions?.menu).toBeUndefined();
      expect(result.current.editActions?.error).toBeNull();
    });
  });

  describe('削除できない理由', () => {
    it('deleteReason の結果が disabledReason になる（編集対象の行から計算）', () => {
      const deleteReason = vi.fn((item: Item) =>
        item.usageCount > 0 ? `${item.usageCount}件で使用中` : undefined
      );
      const { result } = setup({ deleteReason });
      act(() => result.current.openEdit(B));
      expect(deleteReason).toHaveBeenCalledWith(B);
      expect(result.current.editActions?.delete?.disabledReason).toBe('5件で使用中');

      act(() => result.current.openEdit(A));
      expect(result.current.editActions?.delete?.disabledReason).toBeUndefined();
    });

    it('deleteReason を渡さなければ理由なし', () => {
      const { result } = setup();
      act(() => result.current.openEdit(B));
      expect(result.current.editActions?.delete?.disabledReason).toBeUndefined();
    });
  });

  describe('削除確認', () => {
    it('ダイアログ内の削除で確認の対象が入る。編集は開いたまま、まだ削除はしない', () => {
      const { result, deleteFn } = setup();
      act(() => result.current.openEdit(A));
      act(() => result.current.editActions?.delete?.onDelete());
      expect(result.current.deleteTarget).toBe(A);
      expect(result.current.deleteConfirm.open).toBe(true);
      expect(result.current.editTarget).toBe(A);
      expect(deleteFn).not.toHaveBeenCalled();
    });

    // Escape / キャンセル / 外側クリック。編集の入力は残す
    it('確認を閉じても編集は開いたままで、削除は呼ばれない', () => {
      const { result, deleteFn } = setup();
      act(() => result.current.openEdit(A));
      act(() => result.current.editActions?.delete?.onDelete());
      act(() => result.current.deleteConfirm.onOpenChange(false));
      expect(result.current.deleteTarget).toBeNull();
      expect(result.current.deleteConfirm.open).toBe(false);
      expect(result.current.editTarget).toBe(A);
      expect(deleteFn).not.toHaveBeenCalled();
    });

    it('確認成功で deleteFn が対象で呼ばれ、確認も編集も閉じる', async () => {
      const { result, deleteFn } = setup();
      act(() => result.current.openEdit(A));
      act(() => result.current.editActions?.delete?.onDelete());
      await confirmLikeDialog(result);
      expect(deleteFn).toHaveBeenCalledWith(A);
      expect(result.current.deleteTarget).toBeNull();
      expect(result.current.editTarget).toBeNull();
      expect(result.current.editActions).toBeUndefined();
    });

    it('確認の対象が無いときは何もしない', async () => {
      const { result, deleteFn } = setup();
      await act(async () => {
        await result.current.deleteConfirm.onConfirm();
      });
      expect(deleteFn).not.toHaveBeenCalled();
    });
  });

  describe('削除の失敗', () => {
    async function failOnce(
      err: unknown,
      overrides: Partial<Options> = {}
    ): Promise<ReturnType<typeof setup>> {
      const s = setup({ deleteFn: vi.fn().mockRejectedValue(err), ...overrides });
      act(() => s.result.current.openEdit(A));
      act(() => s.result.current.editActions?.delete?.onDelete());
      await confirmLikeDialog(s.result);
      return s;
    }

    it('Error の message を actions.error に出し、編集は開いたまま', async () => {
      const { result } = await failOnce(new Error('使用中です'));
      expect(result.current.editActions?.error).toBe('使用中です');
      expect(result.current.editTarget).toBe(A);
      expect(result.current.deleteTarget).toBeNull();
    });

    it('Error 以外なら既定の「削除に失敗しました」', async () => {
      const { result } = await failOnce('boom');
      expect(result.current.editActions?.error).toBe('削除に失敗しました');
    });

    it('deleteFallback で既定の文言を差し替えられる', async () => {
      const { result } = await failOnce('boom', { deleteFallback: '役割の削除に失敗しました' });
      expect(result.current.editActions?.error).toBe('役割の削除に失敗しました');
    });

    // 409 の detail から「N 件の作品と M 件の対応表で使われている」を組み立てる画面向け
    it('deleteErrorMessage で 409 の中身から文言を作れる', async () => {
      const deleteErrorMessage = vi.fn((err: unknown) =>
        err instanceof ApiError && err.status === 409 ? '対応表で使われています' : '不明'
      );
      const { result } = await failOnce(new ApiError(409, 'conflict', { aliasCount: 2 }), {
        deleteErrorMessage
      });
      expect(result.current.editActions?.error).toBe('対応表で使われています');
    });

    it('別の対象を開くと前のエラーは消える', async () => {
      const { result } = await failOnce(new Error('失敗した'));
      expect(result.current.editActions?.error).toBe('失敗した');
      act(() => result.current.openEdit(B));
      expect(result.current.editActions?.error).toBeNull();
    });

    it('やり直して成功すればエラーも編集も消える', async () => {
      const deleteFn = vi
        .fn<(item: Item) => Promise<unknown>>()
        .mockRejectedValueOnce(new Error('1 回目'))
        .mockResolvedValueOnce(undefined);
      const { result } = setup({ deleteFn });
      act(() => result.current.openEdit(A));
      act(() => result.current.editActions?.delete?.onDelete());
      await confirmLikeDialog(result);
      expect(result.current.editActions?.error).toBe('1 回目');

      act(() => result.current.editActions?.delete?.onDelete());
      await confirmLikeDialog(result);
      expect(result.current.editTarget).toBeNull();
    });
  });

  describe('menu（削除以外の操作）', () => {
    it('menu を渡さなければ actions.menu は無い', () => {
      const { result } = setup();
      act(() => result.current.openEdit(A));
      expect(result.current.editActions?.menu).toBeUndefined();
    });

    it('ページが組み立てた項目を、編集対象を渡して actions.menu に載せる', () => {
      const onMerge = vi.fn();
      const menu = vi.fn((item: Item) => [{ label: '統合…', onSelect: () => onMerge(item) }]);
      const { result } = setup({ menu });
      act(() => result.current.openEdit(A));
      expect(menu).toHaveBeenCalledWith(
        A,
        expect.objectContaining({ closeEdit: expect.any(Function) })
      );
      expect(result.current.editActions?.menu?.map((m) => m.label)).toEqual(['統合…']);
      result.current.editActions?.menu?.[0].onSelect();
      expect(onMerge).toHaveBeenCalledWith(A);
    });

    // 統合・視聴制限など別のダイアログへ移る操作は、編集を閉じてから開く
    it('項目から closeEdit を呼ぶと編集が閉じる', () => {
      const { result } = setup({
        menu: (_item, { closeEdit }) => [{ label: '統合…', onSelect: closeEdit }]
      });
      act(() => result.current.openEdit(A));
      act(() => result.current.editActions?.menu?.[0].onSelect());
      expect(result.current.editTarget).toBeNull();
    });

    // 廃止・有効化/無効化など、その場で実行する操作。成功で閉じ、失敗は削除と同じ場所へ出す
    it('項目から run で即時操作を実行し、成功で編集を閉じられる', async () => {
      const archive = vi.fn().mockResolvedValue(undefined);
      const { result } = setup({
        menu: (_item, { run, closeEdit }) => [
          {
            label: '廃止にする',
            onSelect: async () => {
              if (await run(archive, { fallback: '廃止に失敗しました' })) closeEdit();
            }
          }
        ]
      });
      act(() => result.current.openEdit(A));
      await act(async () => {
        await result.current.editActions?.menu?.[0].onSelect();
      });
      expect(archive).toHaveBeenCalledOnce();
      expect(result.current.editTarget).toBeNull();
    });

    it('run が失敗したら actions.error に出て、編集は開いたまま', async () => {
      const { result } = setup({
        menu: (_item, { run, closeEdit }) => [
          {
            label: '廃止にする',
            onSelect: async () => {
              const ok = await run(() => Promise.reject('boom'), {
                fallback: '廃止に失敗しました'
              });
              if (ok) closeEdit();
            }
          }
        ]
      });
      act(() => result.current.openEdit(A));
      await act(async () => {
        await result.current.editActions?.menu?.[0].onSelect();
      });
      expect(result.current.editActions?.error).toBe('廃止に失敗しました');
      expect(result.current.editTarget).toBe(A);
    });
  });
});
