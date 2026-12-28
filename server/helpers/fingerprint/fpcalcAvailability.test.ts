import { describe, it, expect, beforeEach, vi } from 'vitest';
import { isFpcalcAvailable, __resetFpcalcAvailabilityForTest } from './fpcalcAvailability';

beforeEach(() => {
  __resetFpcalcAvailabilityForTest();
});

describe('isFpcalcAvailable', () => {
  it('起動できれば true', async () => {
    await expect(isFpcalcAvailable(() => Promise.resolve(true))).resolves.toBe(true);
  });

  it('起動できなければ false', async () => {
    await expect(isFpcalcAvailable(() => Promise.resolve(false))).resolves.toBe(false);
  });

  // 走査中は 1 件ごとに可用性を見るわけではないが、状態 API は画面を開くたび叩かれる
  it('2 回目以降は外部コマンドを叩き直さない', async () => {
    const probe = vi.fn().mockResolvedValue(true);
    await isFpcalcAvailable(probe);
    await isFpcalcAvailable(probe);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  // 同時に来た問い合わせで 2 回起動しない（Promise ごとキャッシュしているか）
  it('同時に呼ばれても外部コマンドは 1 回だけ', async () => {
    const probe = vi.fn().mockResolvedValue(true);
    await Promise.all([isFpcalcAvailable(probe), isFpcalcAvailable(probe)]);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  // 判定できなかった Promise をキャッシュに残すと、以後の全呼び出しが同じ失敗を返す
  it('プローブが投げても例外にせず「無い」として扱う', async () => {
    await expect(isFpcalcAvailable(() => Promise.reject(new Error('spawn 失敗')))).resolves.toBe(
      false
    );
  });
});
