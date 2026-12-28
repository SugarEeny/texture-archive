import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

import { getClientId, resetClientIdForTest } from '../../utils/clientId';
import {
  enableServerEvents,
  resetServerEventsForTest,
  setEventSourceFactoryForTest,
  type ServerEventSourceLike
} from '../../utils/serverEventsStore';
import { useInboxListStaleness } from './useInboxListStaleness';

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

const countOf = (displayed: number, probe: () => Promise<number>) => ({ displayed, probe });
const settle = () => act(async () => {});
const fireInbox = (payload: object) =>
  act(() => {
    source.fire('inbox', new MessageEvent('inbox', { data: JSON.stringify(payload) }));
  });

beforeEach(() => {
  resetServerEventsForTest();
  resetClientIdForTest();
  source = new FakeEventSource();
  setEventSourceFactoryForTest(() => source);
  enableServerEvents();
});

afterEach(() => {
  resetServerEventsForTest();
});

describe('useInboxListStaleness', () => {
  it('count が無ければ他人の合図で汎用の文言（probe しない）', () => {
    const { result } = renderHook(() => useInboxListStaleness());
    expect(result.current.message).toBeNull();
    fireInbox({ origins: [null] });
    expect(result.current.message).toBe('一覧が更新されています');
  });

  it('count があれば probe の結果 − 表示中の件数を「新しく N 件」に固定する', async () => {
    const probe = vi.fn().mockResolvedValue(5);
    const { result } = renderHook(() => useInboxListStaleness(undefined, countOf(3, probe)));
    fireInbox({ origins: [null] });
    await settle();
    expect(probe).toHaveBeenCalledTimes(1);
    expect(result.current.message).toBe('新しく 2 件届きました');
    expect(result.current.parts).toEqual({ before: '新しく ', count: 2, after: ' 件届きました' });
  });

  it('差が 0 以下・probe 失敗は汎用の文言', async () => {
    const same = renderHook(() =>
      useInboxListStaleness(
        undefined,
        countOf(3, () => Promise.resolve(3))
      )
    );
    fireInbox({ origins: [null] });
    await settle();
    expect(same.result.current.message).toBe('一覧が更新されています');

    const failed = renderHook(() =>
      useInboxListStaleness(
        undefined,
        countOf(3, () => Promise.reject(new Error('x')))
      )
    );
    fireInbox({ origins: [null] });
    await settle();
    expect(failed.result.current.message).toBe('一覧が更新されています');
  });

  it('stale 中の 2 回目の合図は probe し直し、基準の displayed は最初のまま', async () => {
    const probe = vi.fn().mockResolvedValueOnce(4).mockResolvedValueOnce(6);
    const { result, rerender } = renderHook(
      ({ d }) => useInboxListStaleness(undefined, countOf(d, probe)),
      { initialProps: { d: 3 } }
    );
    fireInbox({ origins: [null] });
    await settle();
    expect(result.current.message).toBe('新しく 1 件届きました');
    rerender({ d: 4 });
    fireInbox({ origins: [null] });
    await settle();
    expect(probe).toHaveBeenCalledTimes(2);
    expect(result.current.message).toBe('新しく 3 件届きました');
  });

  it('resetKey が変わったら古い probe の結果は捨てる', async () => {
    let resolve: (n: number) => void = () => {};
    const probe = () => new Promise<number>((r) => (resolve = r));
    const { result, rerender } = renderHook(
      ({ k }) => useInboxListStaleness(k, countOf(3, probe)),
      { initialProps: { k: 'a' } }
    );
    fireInbox({ origins: [null] });
    rerender({ k: 'b' });
    await act(async () => resolve(9));
    expect(result.current.message).toBeNull();
    fireInbox({ origins: [null] });
    expect(result.current.message).toBe('一覧が更新されています');
  });

  it('markFresh の後に返った古い probe の結果も捨てる', async () => {
    let resolve: (n: number) => void = () => {};
    const probe = () => new Promise<number>((r) => (resolve = r));
    const { result } = renderHook(() => useInboxListStaleness(undefined, countOf(3, probe)));
    fireInbox({ origins: [null] });
    act(() => result.current.markFresh());
    await act(async () => resolve(9));
    expect(result.current.message).toBeNull();
  });

  it('自分だけの合図では出ない', () => {
    const { result } = renderHook(() => useInboxListStaleness());
    fireInbox({ origins: [getClientId()] });
    expect(result.current.message).toBeNull();
  });

  it('自分と他人が混在なら出る', () => {
    const { result } = renderHook(() => useInboxListStaleness());
    fireInbox({ origins: [getClientId(), 'other'] });
    expect(result.current.message).not.toBeNull();
  });

  it('古い形 {} も他人の合図として扱う', () => {
    const { result } = renderHook(() => useInboxListStaleness());
    fireInbox({});
    expect(result.current.message).not.toBeNull();
  });

  it('再接続（open）だけでは帯の状態が変わらない', () => {
    const { result } = renderHook(() => useInboxListStaleness());
    act(() => source.fire('open', new Event('open')));
    expect(result.current.message).toBeNull();
  });

  it('再接続の再送の合図（他人）で帯が出る', () => {
    const { result } = renderHook(() => useInboxListStaleness());
    act(() => source.fire('open', new Event('open')));
    fireInbox({ origins: ['other'] });
    expect(result.current.message).not.toBeNull();
  });

  it('再接続の再送の合図（自分だけ）では出ない', () => {
    const { result } = renderHook(() => useInboxListStaleness());
    act(() => source.fire('open', new Event('open')));
    fireInbox({ origins: [getClientId()] });
    expect(result.current.message).toBeNull();
  });

  it('markFresh で消え、restore で戻る', () => {
    const { result } = renderHook(() => useInboxListStaleness());
    fireInbox({});
    act(() => result.current.markFresh());
    expect(result.current.message).toBeNull();
    act(() => result.current.restore());
    expect(result.current.message).not.toBeNull();
  });

  it('resetKey が変わると消える', () => {
    const { result, rerender } = renderHook(({ k }) => useInboxListStaleness(k), {
      initialProps: { k: 'a' }
    });
    fireInbox({});
    expect(result.current.message).not.toBeNull();
    rerender({ k: 'b' });
    expect(result.current.message).toBeNull();
  });
});
