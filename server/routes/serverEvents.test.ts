// @vitest-environment node
import express from 'express';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createServerEventHub, type ServerEventHub } from '../helpers/serverEvents/serverEventHub';
import { createServerEventsRouter } from './serverEvents';
import { errorHandler } from '../middleware/errorHandler';
import { stubAuth } from '../test/stubAuth';

/**
 * supertest はストリームを終端までバッファするので使わず、127.0.0.1 限定で listen して
 * fetch + reader で読む（外部プロセスとのポート衝突対策）。DB は使わない。
 */
let server: Server | undefined;
const aborts: AbortController[] = [];

async function afterEachClose(): Promise<void> {
  for (const a of aborts.splice(0)) a.abort();
  if (server) {
    server.closeAllConnections();
    await new Promise<void>((r) => server!.close(() => r()));
    server = undefined;
  }
}

afterEach(afterEachClose);

interface Opts {
  role?: string | null;
  heartbeatMs?: number;
  maxLifetimeMs?: number;
  throttleMs?: number;
}

async function start(opts: Opts = {}): Promise<{ url: string; hub: ServerEventHub }> {
  const hub = createServerEventHub({ throttleMs: opts.throttleMs ?? 10 });
  const app = express();
  if (opts.role !== null) app.use(stubAuth({ role: opts.role ?? 'admin' }));
  app.use(
    '/api',
    createServerEventsRouter({
      hub,
      heartbeatMs: opts.heartbeatMs,
      maxLifetimeMs: opts.maxLifetimeMs
    })
  );
  app.use(errorHandler);
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}/api/events`, hub };
}

async function connect(url: string, headers?: Record<string, string>) {
  const ac = new AbortController();
  aborts.push(ac);
  const res = await fetch(url, { signal: ac.signal, headers });
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  /** 条件を満たすまで読み足す */
  const readUntil = async (pred: (s: string) => boolean): Promise<string> => {
    while (!pred(buf)) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
    }
    return buf;
  };
  return { res, ac, readUntil, reader };
}

async function waitFor(cond: () => boolean): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (cond()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('waitFor timeout');
}

describe('GET /api/events', () => {
  it('SSE のヘッダーと最初の塊（retry とコメント）を返す', async () => {
    const { url } = await start();
    const c = await connect(url);
    expect(c.res.status).toBe(200);
    expect(c.res.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
    expect(c.res.headers.get('cache-control')).toBe('no-cache, no-transform');
    expect(c.res.headers.get('x-accel-buffering')).toBe('no');
    const text = await c.readUntil((s) => s.includes('event: hello'));
    expect(text.startsWith('retry: 5000\n: connected\n\n')).toBe(true);
  });

  it('接続直後に hello（id = 今の最新 id・data は {}）が retry の後に来る', async () => {
    const { url, hub } = await start();
    const c = await connect(url);
    const text = await c.readUntil((s) => s.includes('data: {}\n\n'));
    expect(text).toBe(
      `retry: 5000\n: connected\n\nevent: hello\nid: ${hub.currentId()}\ndata: {}\n\n`
    );
  });

  it('publish すると event: inbox と data: {"origins":[null]} が流れる', async () => {
    const { url, hub } = await start();
    const c = await connect(url);
    await c.readUntil((s) => s.includes('event: hello'));
    hub.publish('inbox');
    const text = await c.readUntil((s) => s.includes('event: inbox'));
    await c.readUntil((s) => s.includes('"origins"'));
    expect(text).toMatch(/event: inbox\nid: [a-z0-9]+\.1\ndata: \{"origins":\[null\]\}\n\n/);
  });

  /** hub に 1 件記録させて、その前の id を返す（切断中の変化を作る） */
  async function recordChange(hub: ServerEventHub, origin: string | null): Promise<string> {
    const before = hub.currentId();
    hub.publish('inbox', origin);
    await waitFor(() => hub.currentId() !== before);
    return before;
  }

  it('Last-Event-ID ヘッダーで再接続すると、hello の後に変化を 1 回ずつ再送する', async () => {
    const { url, hub } = await start();
    const before = await recordChange(hub, 'other');
    const c = await connect(url, { 'Last-Event-ID': before });
    const now = hub.currentId();
    const text = await c.readUntil((s) => s.includes('event: inbox'));
    await c.readUntil((s) => s.endsWith('\n\n') && s.includes('"origins"'));
    expect(text).toBe(
      `retry: 5000\n: connected\n\nevent: hello\nid: ${now}\ndata: {}\n\n` +
        `event: inbox\nid: ${now}\ndata: {"origins":["other"]}\n\n`
    );
  });

  it('クエリ ?lastEventId= でも再送し、ヘッダーが優先される', async () => {
    const { url, hub } = await start();
    const before = await recordChange(hub, 'a');
    const viaQuery = await connect(`${url}?lastEventId=${before}`);
    expect(await viaQuery.readUntil((s) => s.includes('"origins":["a"]'))).toContain(
      'event: inbox'
    );

    // ヘッダーが最新 id（変化なし）、クエリが古い id → ヘッダーが勝てば再送なし
    const latest = hub.currentId();
    const viaBoth = await connect(`${url}?lastEventId=${before}`, { 'Last-Event-ID': latest });
    await viaBoth.readUntil((s) => s.includes('event: hello'));
    hub.publish('inbox', 'later');
    const text = await viaBoth.readUntil((s) => s.includes('"origins":["later"]'));
    expect(text).not.toContain('"origins":["a"]');
  });

  it('自分だけの書き込みは [自分] で再送する（クライアントが自分の変化と判別できる）', async () => {
    const { url, hub } = await start();
    const before = await recordChange(hub, 'me');
    const c = await connect(url, { 'Last-Event-ID': before });
    const text = await c.readUntil((s) => s.includes('"origins"'));
    expect(text).toContain('data: {"origins":["me"]}');
  });

  it('起動 ID が違う Last-Event-ID は再送しない', async () => {
    const { url, hub } = await start();
    await recordChange(hub, 'a');
    const c = await connect(url, { 'Last-Event-ID': 'deadbeef.0' });
    await c.readUntil((s) => s.includes('event: hello'));
    hub.publish('inbox', 'next');
    const text = await c.readUntil((s) => s.includes('"origins":["next"]'));
    expect(text.match(/event: inbox/g)).toHaveLength(1);
  });

  it('初回（id 無し）は過去の変化を再送しない', async () => {
    const { url, hub } = await start();
    await recordChange(hub, 'a');
    const c = await connect(url);
    await c.readUntil((s) => s.includes('event: hello'));
    hub.publish('inbox', 'next');
    const text = await c.readUntil((s) => s.includes('"origins":["next"]'));
    expect(text).not.toContain('"origins":["a"]');
  });

  it('heartbeat のコメント行が流れる', async () => {
    const { url } = await start({ heartbeatMs: 20 });
    const c = await connect(url);
    const text = await c.readUntil((s) => s.includes(': ping\n\n'));
    expect(text).toContain(': ping\n\n');
  });

  it('クライアントが切ると購読が解除される', async () => {
    const { url, hub } = await start();
    const c = await connect(url);
    await c.readUntil((s) => s.includes('event: hello'));
    expect(hub.subscriberCount()).toBe(1);
    c.ac.abort();
    await waitFor(() => hub.subscriberCount() === 0);
  });

  it('maxLifetimeMs を超えるとサーバーが閉じる', async () => {
    const { url, hub } = await start({ maxLifetimeMs: 50 });
    const c = await connect(url);
    await c.readUntil(() => false); // done まで読む（閉じなければ timeout で落ちる）
    await waitFor(() => hub.subscriberCount() === 0);
  });

  it('hub.closeAll() で接続が閉じる', async () => {
    const { url, hub } = await start();
    const c = await connect(url);
    await c.readUntil((s) => s.includes('event: hello'));
    hub.closeAll();
    await c.readUntil(() => false);
    expect(hub.subscriberCount()).toBe(0);
  });

  it('一般ユーザーも接続できる（hello が来る）', async () => {
    const { url } = await start({ role: 'user' });
    const c = await connect(url);
    expect(c.res.status).toBe(200);
    await c.readUntil((s) => s.includes('event: hello'));
  });

  it('一般ユーザーには inbox を送らず bookmarkLists だけ送る', async () => {
    const { url, hub } = await start({ role: 'user' });
    const c = await connect(url);
    await c.readUntil((s) => s.includes('event: hello'));
    hub.publish('inbox', 'x');
    hub.publish('bookmarkLists', 'y');
    const text = await c.readUntil((s) => s.includes('"origins":["y"]'));
    expect(text).toContain('event: bookmarkLists');
    expect(text).not.toContain('event: inbox');
  });

  it('admin には inbox も bookmarkLists も届く', async () => {
    const { url, hub } = await start({ role: 'admin' });
    const c = await connect(url);
    await c.readUntil((s) => s.includes('event: hello'));
    hub.publish('inbox', 'x');
    hub.publish('bookmarkLists', 'y');
    const text = await c.readUntil(
      (s) => s.includes('"origins":["x"]') && s.includes('"origins":["y"]')
    );
    expect(text).toContain('event: inbox');
    expect(text).toContain('event: bookmarkLists');
  });

  it('再接続の再送も受け手で絞る（一般ユーザーは bookmarkLists だけ・admin は両方）', async () => {
    const user = await start({ role: 'user' });
    const before = user.hub.currentId();
    user.hub.publish('inbox', 'a');
    user.hub.publish('bookmarkLists', 'b');
    await waitFor(() => user.hub.currentId() !== before);
    await new Promise((r) => setTimeout(r, 50));
    const cu = await connect(user.url, { 'Last-Event-ID': before });
    const userText = await cu.readUntil((s) => s.includes('"origins":["b"]'));
    expect(userText).not.toContain('event: inbox');

    // 同じ hub に admin 用のサーバーをもう 1 台立てるのは重いので、別の start で同様に確かめる
    await afterEachClose();
    const admin = await start({ role: 'admin' });
    const b2 = admin.hub.currentId();
    admin.hub.publish('inbox', 'a');
    admin.hub.publish('bookmarkLists', 'b');
    await waitFor(() => admin.hub.changesSince(b2).size === 2);
    const ca = await connect(admin.url, { 'Last-Event-ID': b2 });
    const adminText = await ca.readUntil(
      (s) => s.includes('"origins":["a"]') && s.includes('"origins":["b"]')
    );
    expect(adminText).toContain('event: inbox');
  });

  it('未ログインは 401', async () => {
    const hub = createServerEventHub();
    const app = express();
    app.use('/api', createServerEventsRouter({ hub }));
    const res = await request(app).get('/api/events');
    expect(res.status).toBe(401);
  });
});
