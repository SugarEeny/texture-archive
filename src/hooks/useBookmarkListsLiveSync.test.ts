import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('../services/api', () => ({
  api: { getBookmarkLists: vi.fn() }
}));

import { api } from '../services/api';
import {
  resetBookmarkListsStoreForTest,
  seedBookmarkListsForTest
} from '../utils/bookmarkListsStore';
import { getClientId } from '../utils/clientId';
import {
  enableServerEvents,
  resetServerEventsForTest,
  setEventSourceFactoryForTest,
  type ServerEventSourceLike
} from '../utils/serverEventsStore';
import { useBookmarkListsLiveSync } from './useBookmarkListsLiveSync';

const mockGet = vi.mocked(api.getBookmarkLists);

class FakeEventSource implements ServerEventSourceLike {
  readyState = 0;
  close = vi.fn();
  private listeners = new Map<string, Array<(ev: Event) => void>>();
  addEventListener(type: string, l: (ev: Event) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), l]);
  }
  fire(type: string, data: object): void {
    const ev = new MessageEvent(type, { data: JSON.stringify(data) });
    for (const l of this.listeners.get(type) ?? []) l(ev);
  }
}

let source: FakeEventSource;

beforeEach(() => {
  vi.clearAllMocks();
  resetBookmarkListsStoreForTest();
  seedBookmarkListsForTest([]);
  mockGet.mockResolvedValue([]);
  source = new FakeEventSource();
  setEventSourceFactoryForTest(() => source);
  enableServerEvents();
});

afterEach(() => {
  resetServerEventsForTest();
});

describe('useBookmarkListsLiveSync', () => {
  it('他の発信元の合図で一覧を取り直す', async () => {
    renderHook(() => useBookmarkListsLiveSync(true));
    source.fire('bookmarkLists', { origins: ['other'] });
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
  });

  it('自分のタブ発だけの合図は無視する', async () => {
    renderHook(() => useBookmarkListsLiveSync(true));
    source.fire('bookmarkLists', { origins: [getClientId()] });
    await new Promise((r) => setTimeout(r, 0));
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('enabled=false の間は購読しない', async () => {
    renderHook(() => useBookmarkListsLiveSync(false));
    source.fire('bookmarkLists', { origins: ['other'] });
    await new Promise((r) => setTimeout(r, 0));
    expect(mockGet).not.toHaveBeenCalled();
  });
});
