/**
 * 閉じる時の取りこぼし検証。ここでは **useViewSession をモックしない**。
 * cleanup の実行順（登録順）に依存する不具合は、useViewSession をモックすると
 * アキュムレータが常に生きているように見えて検出できないため。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../../services/api', () => ({
  api: { startViewSession: vi.fn(), beatViewSession: vi.fn() }
}));
import { api } from '../../services/api';
import { usePageViewSession } from './usePageViewSession';
import { resetViewSessionsForTest } from './useViewSession';
import type { PageGroup } from './pageGrouping';

const mockStart = vi.mocked(api.startViewSession);
const mockBeat = vi.mocked(api.beatViewSession);

const pair = (right: number, left: number): PageGroup => ({ kind: 'pair', right, left });

async function settle() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  resetViewSessionsForTest();
  mockStart.mockReset().mockResolvedValue(1);
  mockBeat.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('usePageViewSession（閉じる時）', () => {
  it('最後に開いていたページが確定に含まれる', async () => {
    // cleanup は登録順に走る。useViewSession の cleanup がアキュムレータを捨てるので、
    // 取りこぼし確定をその後ろに置くと最後のページが黙って消える
    const { unmount } = renderHook(() =>
      usePageViewSession({ contentId: 3, currentGroup: pair(4, 5) })
    );
    await settle();

    unmount();
    // 猶予タイマー（StrictMode 対策）を越えて確定させる
    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });

    const final = mockBeat.mock.calls.find((c) => c[1].final);
    expect(final).toBeDefined();
    const total = final?.[1].unitDeltas?.reduce((a, b) => a + b, 0) ?? 0;
    expect(total).toBe(2);
  });
});
