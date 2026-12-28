import { describe, it, expect, vi } from 'vitest';
import { runEditOpenConfirm } from './runEditOpenConfirm';

function makeParams(overrides: Record<string, unknown> = {}) {
  return {
    title: 'タイトル',
    hasDeletedExistingFiles: false,
    selectedVariantFileSlot: null as unknown,
    existingSlots: [{ id: 'main' }] as { id: string }[],
    setSelectedSlotId: vi.fn(),
    setFormErrors: vi.fn(),
    setError: vi.fn(),
    extraValidation: () => ({ ok: true as const }),
    setIsConfirmOpen: vi.fn(),
    scrollToError: undefined as (() => void) | undefined,
    ...overrides
  };
}

describe('runEditOpenConfirm', () => {
  it('全て有効なら setIsConfirmOpen(true) が呼ばれる', () => {
    const p = makeParams();
    runEditOpenConfirm(p);
    expect(p.setIsConfirmOpen).toHaveBeenCalledWith(true);
  });

  it('title が空なら setFormErrors + setError を呼び setIsConfirmOpen を呼ばない', () => {
    const p = makeParams({ title: '  ' });
    runEditOpenConfirm(p);
    expect(p.setFormErrors).toHaveBeenCalled();
    expect(p.setError).toHaveBeenCalledWith('入力内容に不備があります');
    expect(p.setIsConfirmOpen).not.toHaveBeenCalled();
  });

  it('hasDeletedExistingFiles=true でも setIsConfirmOpen(true) が呼ばれる（ページ削除は keep マニフェストで対応）', () => {
    const p = makeParams({ hasDeletedExistingFiles: true });
    runEditOpenConfirm(p);
    expect(p.setIsConfirmOpen).toHaveBeenCalledWith(true);
  });

  it('extraValidation が { ok: false } なら setIsConfirmOpen を呼ばない', () => {
    const setErrorInner = vi.fn();
    const p = makeParams({
      extraValidation: () => ({ ok: false as const, setError: setErrorInner })
    });
    runEditOpenConfirm(p);
    expect(setErrorInner).toHaveBeenCalled();
    expect(p.setIsConfirmOpen).not.toHaveBeenCalled();
  });
});
