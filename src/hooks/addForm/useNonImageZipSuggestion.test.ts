import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { useNonImageZipSuggestion } from './useNonImageZipSuggestion';
import { NON_IMAGE_ZIP_GUIDE } from '../../utils/nonImageZipGuide';

function setup(
  opts: {
    error?: string | null;
    nonImages?: boolean | null;
    rejected?: { slotId: string; files: File[] } | null;
  } = {}
) {
  const setContentTypeId = vi.fn();
  const setError = vi.fn();
  const handleFileDrop = vi.fn();
  const clearRejectedDrop = vi.fn();
  const hook = renderHook(() =>
    useNonImageZipSuggestion({
      error: opts.error ?? null,
      setError,
      setContentTypeId,
      files: {
        mainSlotZipHasNonImages: opts.nonImages ?? null,
        rejectedDrop: opts.rejected ?? null,
        clearRejectedDrop,
        handleFileDrop
      }
    })
  );
  return { hook, setContentTypeId, setError, handleFileDrop, clearRejectedDrop };
}

describe('useNonImageZipSuggestion', () => {
  it('画像以外入りの zip がある状態で manga を選ぶと案内を出し、選択自体は通す', () => {
    const { hook, setContentTypeId, setError } = setup({ nonImages: true });
    act(() => hook.result.current.setContentTypeId('manga'));
    expect(setError).toHaveBeenCalledWith(NON_IMAGE_ZIP_GUIDE);
    expect(setContentTypeId).toHaveBeenCalledWith('manga');
  });

  it('画像のみの zip なら案内を出さない', () => {
    const { hook, setContentTypeId, setError } = setup({ nonImages: false });
    act(() => hook.result.current.setContentTypeId('cg'));
    expect(setError).not.toHaveBeenCalled();
    expect(setContentTypeId).toHaveBeenCalledWith('cg');
  });

  it('files を選ぶ時は案内を出さない', () => {
    const { hook, setError } = setup({ nonImages: true });
    act(() => hook.result.current.setContentTypeId('files'));
    expect(setError).not.toHaveBeenCalled();
  });

  it('案内が出ている間だけ操作を返す', () => {
    expect(setup({ error: '別のエラー' }).hook.result.current.errorAction).toBeUndefined();
    expect(setup({ error: NON_IMAGE_ZIP_GUIDE }).hook.result.current.errorAction?.label).toBe(
      'その他ファイルにする'
    );
  });

  it('操作で files に切り替え、弾いたドロップがあれば files として入れ直す', () => {
    const file = new File(['x'], 'a.zip');
    const { hook, setContentTypeId, setError, handleFileDrop, clearRejectedDrop } = setup({
      error: NON_IMAGE_ZIP_GUIDE,
      rejected: { slotId: 'main', files: [file] }
    });
    act(() => hook.result.current.errorAction?.onClick());
    expect(setError).toHaveBeenCalledWith(null);
    expect(setContentTypeId).toHaveBeenCalledWith('files');
    expect(handleFileDrop).toHaveBeenCalledWith('main', [file], 'files');
    expect(clearRejectedDrop).toHaveBeenCalled();
  });

  it('弾いたドロップが無ければ切り替えだけ行う', () => {
    const { hook, setContentTypeId, handleFileDrop } = setup({ error: NON_IMAGE_ZIP_GUIDE });
    act(() => hook.result.current.errorAction?.onClick());
    expect(setContentTypeId).toHaveBeenCalledWith('files');
    expect(handleFileDrop).not.toHaveBeenCalled();
  });
});
