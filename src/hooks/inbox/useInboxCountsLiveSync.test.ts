import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('../../services/api', () => ({
  api: { getInboxCounts: vi.fn() }
}));

import { api } from '../../services/api';
import { resetInboxCountsForTest } from '../../utils/inboxCountsStore';
import {
  enableServerEvents,
  resetServerEventsForTest,
  setEventSourceFactoryForTest,
  type ServerEventSourceLike
} from '../../utils/serverEventsStore';
import { useInboxCountsLiveSync } from './useInboxCountsLiveSync';

const mockGet = vi.mocked(api.getInboxCounts);

class FakeEventSource implements ServerEventSourceLike {
  readyState = 0;
  close = vi.fn();
  private listeners = new Map<string, Array<(ev: Event) => void>>();
  addEventListener(type: string, l: (ev: Event) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), l]);
  }
  fire(type: string, ev: Event): void {
    for (const l of this.listeners.get(type) ?? []) l(ev);
  }
}

let source: FakeEventSource;

beforeEach(() => {
  vi.clearAllMocks();
  resetInboxCountsForTest();
  mockGet.mockResolvedValue({ metadata: 1, creators: 3, publishers: 0 });
  source = new FakeEventSource();
  setEventSourceFactoryForTest(() => source);
  enableServerEvents();
});

afterEach(() => {
  resetServerEventsForTest();
});

describe('useInboxCountsLiveSync', () => {
  it('inbox の合図で件数を取り直す', async () => {
    renderHook(() => useInboxCountsLiveSync(true));
    source.fire('inbox', new MessageEvent('inbox', { data: '{}' }));
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
  });

  it('接続が開いたとき・切れたときにも取り直す', async () => {
    renderHook(() => useInboxCountsLiveSync(true));
    source.fire('open', new Event('open'));
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
    // 取得完了後なので、次の status はまた新しい取得になる
    await new Promise((r) => setTimeout(r, 0));
    source.readyState = 2;
    source.fire('error', new Event('error'));
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
  });

  it('enabled=false なら何も取らない', async () => {
    renderHook(() => useInboxCountsLiveSync(false));
    source.fire('inbox', new MessageEvent('inbox', { data: '{}' }));
    source.fire('open', new Event('open'));
    await new Promise((r) => setTimeout(r, 0));
    expect(mockGet).not.toHaveBeenCalled();
  });
});
