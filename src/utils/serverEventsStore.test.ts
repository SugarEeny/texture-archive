import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeServerEvents,
  disableServerEvents,
  enableServerEvents,
  resetServerEventsForTest,
  setEventSourceFactoryForTest,
  subscribeServerEvent,
  subscribeServerEventsStatus,
  type ServerEventSourceLike
} from './serverEventsStore';
import { SERVER_EVENT_NAMES, SERVER_HELLO_EVENT } from '../types/serverEvents';

class FakeEventSource implements ServerEventSourceLike {
  readyState = 0;
  close = vi.fn(() => {
    this.readyState = 2;
  });
  private listeners = new Map<string, Array<(ev: Event) => void>>();
  constructor(readonly url: string) {}
  addEventListener(type: string, l: (ev: Event) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), l]);
  }
  private fire(type: string, ev: Event): void {
    for (const l of this.listeners.get(type) ?? []) l(ev);
  }
  emitOpen(): void {
    this.readyState = 1;
    this.fire('open', new Event('open'));
  }
  emitNamed(name: string, data: string, lastEventId = ''): void {
    this.fire(name, new MessageEvent(name, { data, lastEventId }));
  }
  emitError(readyState: number): void {
    this.readyState = readyState;
    this.fire('error', new Event('error'));
  }
}

let sources: FakeEventSource[];

function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers();
  sources = [];
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  setEventSourceFactoryForTest((url) => {
    const s = new FakeEventSource(url);
    sources.push(s);
    return s;
  });
});

afterEach(() => {
  resetServerEventsForTest();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('serverEventsStore', () => {
  it('enable で /api/events に 1 本繋ぎ、2 回呼んでも増えない', () => {
    enableServerEvents();
    enableServerEvents();
    expect(sources).toHaveLength(1);
    expect(sources[0].url).toBe('/api/events');
  });

  it('disable / close で閉じる', () => {
    enableServerEvents();
    disableServerEvents();
    expect(sources[0].close).toHaveBeenCalled();
    enableServerEvents();
    closeServerEvents();
    expect(sources[1].close).toHaveBeenCalled();
  });

  it('EventSource が無い環境では何もしない', () => {
    resetServerEventsForTest();
    vi.stubGlobal('EventSource', undefined);
    expect(() => enableServerEvents()).not.toThrow();
  });

  it('enable の時点で hidden なら開かず、visible になって開く', () => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    enableServerEvents();
    expect(sources).toHaveLength(0);
    setVisibility('visible');
    expect(sources).toHaveLength(1);
  });

  it('hidden で閉じ、visible で新しい接続を開く。接続中の visible では増えない', () => {
    enableServerEvents();
    setVisibility('visible');
    expect(sources).toHaveLength(1);
    setVisibility('hidden');
    expect(sources[0].close).toHaveBeenCalled();
    setVisibility('visible');
    expect(sources).toHaveLength(2);
  });

  it('disable 後の visible では開かない', () => {
    enableServerEvents();
    disableServerEvents();
    setVisibility('visible');
    expect(sources).toHaveLength(1);
  });

  it('合図の data を JSON.parse して購読者に渡し、解除できる', () => {
    const cb = vi.fn();
    const off = subscribeServerEvent('inbox', cb);
    enableServerEvents();
    sources[0].emitNamed('inbox', '{}');
    expect(cb).toHaveBeenCalledWith({});
    off();
    sources[0].emitNamed('inbox', '{}');
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('parse できない data は捨てる', () => {
    const cb = vi.fn();
    subscribeServerEvent('inbox', cb);
    enableServerEvents();
    sources[0].emitNamed('inbox', 'not json');
    expect(cb).not.toHaveBeenCalled();
  });

  it('open で status open を通知する', () => {
    const cb = vi.fn();
    subscribeServerEventsStatus(cb);
    enableServerEvents();
    sources[0].emitOpen();
    expect(cb).toHaveBeenCalledWith('open');
  });

  it('CONNECTING の error はブラウザに任せる（lost も再接続もしない）', () => {
    const cb = vi.fn();
    subscribeServerEventsStatus(cb);
    enableServerEvents();
    sources[0].emitError(0);
    vi.advanceTimersByTime(120000);
    expect(cb).not.toHaveBeenCalled();
    expect(sources).toHaveLength(1);
  });

  it('CLOSED の error は lost を通知し、間隔を広げて自前再接続し、open で戻す', () => {
    const cb = vi.fn();
    subscribeServerEventsStatus(cb);
    enableServerEvents();
    sources[0].emitError(2);
    expect(cb).toHaveBeenLastCalledWith('lost');
    vi.advanceTimersByTime(1999);
    expect(sources).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sources).toHaveLength(2);
    sources[1].emitError(2);
    vi.advanceTimersByTime(3999);
    expect(sources).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sources).toHaveLength(3);
    sources[2].emitOpen();
    expect(cb).toHaveBeenLastCalledWith('open');
    sources[2].emitError(2);
    vi.advanceTimersByTime(2000);
    expect(sources).toHaveLength(4);
  });

  it('disable で再接続待ちのタイマーも止まる', () => {
    enableServerEvents();
    sources[0].emitError(2);
    disableServerEvents();
    vi.advanceTimersByTime(120000);
    expect(sources).toHaveLength(1);
  });

  it('hidden になると再接続待ちも止まる', () => {
    enableServerEvents();
    sources[0].emitError(2);
    setVisibility('hidden');
    vi.advanceTimersByTime(120000);
    expect(sources).toHaveLength(1);
  });

  describe('最後に受けた id の送り返し（Last-Event-ID 相当）', () => {
    it('合図の lastEventId を覚え、visible で開き直す URL に付く', () => {
      enableServerEvents();
      sources[0].emitNamed('inbox', '{}', 'abc.5');
      setVisibility('hidden');
      setVisibility('visible');
      expect(sources[1].url).toBe('/api/events?lastEventId=abc.5');
    });

    it('hello の id も覚えるが購読者には配らない', () => {
      const cb = vi.fn();
      for (const name of SERVER_EVENT_NAMES) subscribeServerEvent(name, cb);
      enableServerEvents();
      sources[0].emitNamed(SERVER_HELLO_EVENT, '{}', 'abc.9');
      expect(cb).not.toHaveBeenCalled();
      setVisibility('hidden');
      setVisibility('visible');
      expect(sources[1].url).toBe('/api/events?lastEventId=abc.9');
    });

    it('CLOSED 後の自前再接続 URL にも付く（id は encodeURIComponent）', () => {
      enableServerEvents();
      sources[0].emitNamed('inbox', '{}', 'a b.1');
      sources[0].emitError(2);
      vi.advanceTimersByTime(2000);
      expect(sources[1].url).toBe('/api/events?lastEventId=a%20b.1');
    });

    it('lastEventId が空なら覚えない', () => {
      enableServerEvents();
      sources[0].emitNamed('inbox', '{}', '');
      setVisibility('hidden');
      setVisibility('visible');
      expect(sources[1].url).toBe('/api/events');
    });

    it('disable で捨て、次の enable は素の URL', () => {
      enableServerEvents();
      sources[0].emitNamed('inbox', '{}', 'abc.5');
      disableServerEvents();
      enableServerEvents();
      expect(sources[1].url).toBe('/api/events');
    });
  });
});
