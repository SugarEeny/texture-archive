// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServerEventHub, resetServerEventsForTest, serverEvents } from './serverEventHub.js';

function makeSub() {
  return { isAdmin: true, send: vi.fn(), close: vi.fn() };
}

describe('serverEventHub', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('throttleMs 内の複数 publish は 1 回に束ねる', () => {
    const hub = createServerEventHub({ throttleMs: 500 });
    const sub = makeSub();
    hub.subscribe(sub);
    hub.publish('inbox');
    hub.publish('inbox');
    vi.advanceTimersByTime(499);
    hub.publish('inbox');
    expect(sub.send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(sub.send).toHaveBeenCalledTimes(1);
    expect(sub.send).toHaveBeenCalledWith('inbox', { origins: [null] }, expect.any(String));
  });

  it('同じ発信元は 1 つにまとまる', () => {
    const hub = createServerEventHub({ throttleMs: 500 });
    const sub = makeSub();
    hub.subscribe(sub);
    hub.publish('inbox', 'a');
    hub.publish('inbox', 'a');
    vi.advanceTimersByTime(500);
    expect(sub.send).toHaveBeenCalledWith('inbox', { origins: ['a'] }, expect.any(String));
  });

  it('自分と null が混ざると両方載る。送信後はクリアされる', () => {
    const hub = createServerEventHub({ throttleMs: 500 });
    const sub = makeSub();
    hub.subscribe(sub);
    hub.publish('inbox', 'a');
    hub.publish('inbox', null);
    vi.advanceTimersByTime(500);
    expect(sub.send).toHaveBeenLastCalledWith(
      'inbox',
      { origins: ['a', null] },
      expect.any(String)
    );
    hub.publish('inbox', 'b');
    vi.advanceTimersByTime(500);
    expect(sub.send).toHaveBeenLastCalledWith('inbox', { origins: ['b'] }, expect.any(String));
  });

  it('発信元が 16 を超えたら以降は追加せず null を 1 つ入れる', () => {
    const hub = createServerEventHub({ throttleMs: 500 });
    const sub = makeSub();
    hub.subscribe(sub);
    for (let i = 0; i < 20; i++) hub.publish('inbox', `id${i}`);
    vi.advanceTimersByTime(500);
    const { origins } = sub.send.mock.calls[0][1] as { origins: (string | null)[] };
    expect(origins).toHaveLength(17);
    expect(origins.filter((o) => o === null)).toHaveLength(1);
    expect(origins).not.toContain('id16');
  });

  it('シングルトン経由でも origin が届く', () => {
    resetServerEventsForTest();
    const sub = makeSub();
    serverEvents.subscribe(sub);
    serverEvents.publish('inbox', 'z');
    vi.advanceTimersByTime(500);
    expect(sub.send).toHaveBeenCalledWith('inbox', { origins: ['z'] }, expect.any(String));
    resetServerEventsForTest();
  });

  it('publish が続いても throttleMs ごとに届く', () => {
    const hub = createServerEventHub({ throttleMs: 500 });
    const sub = makeSub();
    hub.subscribe(sub);
    for (let i = 0; i < 10; i++) {
      hub.publish('inbox');
      vi.advanceTimersByTime(250);
    }
    expect(sub.send).toHaveBeenCalledTimes(5);
  });

  it('解除後は届かない', () => {
    const hub = createServerEventHub({ throttleMs: 500 });
    const sub = makeSub();
    const unsubscribe = hub.subscribe(sub);
    hub.publish('inbox');
    unsubscribe();
    vi.advanceTimersByTime(1000);
    expect(sub.send).not.toHaveBeenCalled();
    expect(hub.subscriberCount()).toBe(0);
  });

  it('購読者 0 でも束ねて記録し、id が進む。後から changesSince で拾える', () => {
    const hub = createServerEventHub({ throttleMs: 100 });
    const base = hub.currentId();
    hub.publish('inbox', 'a');
    hub.publish('inbox', 'b');
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(100);
    expect(hub.currentId()).not.toBe(base);
    expect(hub.changesSince(base).get('inbox')).toEqual(['a', 'b']);
  });

  it('最後の購読者が外れても待機中のタイマーは残り、flush で記録される', () => {
    const hub = createServerEventHub({ throttleMs: 100 });
    const base = hub.currentId();
    const unsubscribe = hub.subscribe(makeSub());
    hub.publish('inbox', 'a');
    unsubscribe();
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(100);
    expect(hub.changesSince(base).get('inbox')).toEqual(['a']);
  });

  it('flush で購読者へ id 付きで送り、id は currentId と一致する', () => {
    const hub = createServerEventHub({ throttleMs: 100 });
    const sub = makeSub();
    hub.subscribe(sub);
    hub.publish('inbox');
    vi.advanceTimersByTime(100);
    expect(sub.send).toHaveBeenCalledWith('inbox', { origins: [null] }, hub.currentId());
  });

  it('シングルトンも currentId / changesSince を委譲する', () => {
    resetServerEventsForTest();
    const base = serverEvents.currentId();
    serverEvents.publish('inbox', 'q');
    vi.advanceTimersByTime(500);
    expect(serverEvents.changesSince(base).get('inbox')).toEqual(['q']);
    resetServerEventsForTest();
  });

  it('1 購読者が throw しても他には届く', () => {
    const hub = createServerEventHub({ throttleMs: 100 });
    const bad = {
      isAdmin: true,
      send: vi.fn(() => {
        throw new Error('boom');
      }),
      close: vi.fn()
    };
    const good = makeSub();
    hub.subscribe(bad);
    hub.subscribe(good);
    hub.publish('inbox');
    vi.advanceTimersByTime(100);
    expect(bad.send).toHaveBeenCalledTimes(1);
    expect(good.send).toHaveBeenCalledTimes(1);
  });

  it('closeAll は全購読者を close して解除し、待機中の合図も捨てる', () => {
    const hub = createServerEventHub({ throttleMs: 100 });
    const a = makeSub();
    const b = makeSub();
    hub.subscribe(a);
    hub.subscribe(b);
    hub.publish('inbox');
    hub.closeAll();
    expect(a.close).toHaveBeenCalledTimes(1);
    expect(b.close).toHaveBeenCalledTimes(1);
    expect(hub.subscriberCount()).toBe(0);
    vi.advanceTimersByTime(1000);
    expect(a.send).not.toHaveBeenCalled();
  });

  it('closeAll 中に close が throw しても残りを close する', () => {
    const hub = createServerEventHub();
    const bad = {
      isAdmin: true,
      send: vi.fn(),
      close: vi.fn(() => {
        throw new Error('x');
      })
    };
    const good = makeSub();
    hub.subscribe(bad);
    hub.subscribe(good);
    hub.closeAll();
    expect(good.close).toHaveBeenCalledTimes(1);
  });

  it('resetServerEventsForTest で共有インスタンスの購読者が空になる', () => {
    const sub = makeSub();
    serverEvents.subscribe(sub);
    expect(serverEvents.subscriberCount()).toBe(1);
    resetServerEventsForTest();
    expect(serverEvents.subscriberCount()).toBe(0);
    expect(sub.close).toHaveBeenCalledTimes(1);
  });

  it('admin 宛ての合図は管理者でない購読者へ送らず、全員宛ては送る', () => {
    const hub = createServerEventHub({ throttleMs: 10 });
    const admin = makeSub();
    const user = { ...makeSub(), isAdmin: false };
    hub.subscribe(admin);
    hub.subscribe(user);
    hub.publish('inbox');
    hub.publish('bookmarkLists');
    vi.advanceTimersByTime(100);
    expect(admin.send).toHaveBeenCalledTimes(2);
    expect(user.send).toHaveBeenCalledTimes(1);
    expect(user.send).toHaveBeenCalledWith(
      'bookmarkLists',
      { origins: [null] },
      expect.any(String)
    );
  });
});
