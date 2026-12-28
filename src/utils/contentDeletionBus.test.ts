import { describe, it, expect, vi } from 'vitest';
import { notifyContentsDeleted, subscribeContentsDeleted } from './contentDeletionBus';

describe('contentDeletionBus', () => {
  it('削除された contentId が購読者へ届く', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeContentsDeleted(listener);
    notifyContentsDeleted([3, 7], { permanent: false });
    expect(listener).toHaveBeenCalledWith([3, 7], { permanent: false });
    unsubscribe();
  });

  it('複数の購読者に同時通知する', () => {
    const a = vi.fn();
    const b = vi.fn();
    const ua = subscribeContentsDeleted(a);
    const ub = subscribeContentsDeleted(b);
    notifyContentsDeleted([1], { permanent: false });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    ua();
    ub();
  });

  it('解除後は通知されない', () => {
    const listener = vi.fn();
    subscribeContentsDeleted(listener)();
    notifyContentsDeleted([1], { permanent: false });
    expect(listener).not.toHaveBeenCalled();
  });

  // 完全削除でしか後片付けしない購読者（アップロードのキュー）が見分けるため
  it('完全削除かどうかを購読者へ渡す', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeContentsDeleted(listener);
    notifyContentsDeleted([5], { permanent: true });
    expect(listener).toHaveBeenCalledWith([5], { permanent: true });
    unsubscribe();
  });

  it('空配列では通知しない', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeContentsDeleted(listener);
    notifyContentsDeleted([], { permanent: true });
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });
});
