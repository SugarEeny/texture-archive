import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  enableServerEvents,
  resetServerEventsForTest,
  setEventSourceFactoryForTest,
  type ServerEventSourceLike
} from '../utils/serverEventsStore';
import { useServerEvent, useServerEventsStatus } from './useServerEvents';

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
  source = new FakeEventSource();
  setEventSourceFactoryForTest(() => source);
  enableServerEvents();
});

afterEach(() => {
  resetServerEventsForTest();
});

describe('useServerEvent', () => {
  it('合図で cb を呼び、再レンダー後は最新の cb が呼ばれる', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ cb }) => useServerEvent('inbox', cb), {
      initialProps: { cb: first }
    });
    source.fire('inbox', new MessageEvent('inbox', { data: '{}' }));
    expect(first).toHaveBeenCalledTimes(1);
    rerender({ cb: second });
    source.fire('inbox', new MessageEvent('inbox', { data: '{}' }));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('アンマウントで購読を外す', () => {
    const cb = vi.fn();
    const { unmount } = renderHook(() => useServerEvent('inbox', cb));
    unmount();
    source.fire('inbox', new MessageEvent('inbox', { data: '{}' }));
    expect(cb).not.toHaveBeenCalled();
  });

  it('enabled=false なら購読しない', () => {
    const cb = vi.fn();
    renderHook(() => useServerEvent('inbox', cb, false));
    source.fire('inbox', new MessageEvent('inbox', { data: '{}' }));
    expect(cb).not.toHaveBeenCalled();
  });
});

describe('useServerEventsStatus', () => {
  it('open を cb へ渡し、アンマウントで外す', () => {
    const cb = vi.fn();
    const { unmount } = renderHook(() => useServerEventsStatus(cb));
    source.fire('open', new Event('open'));
    expect(cb).toHaveBeenCalledWith('open');
    unmount();
    source.fire('open', new Event('open'));
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
