// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'events';
import request from 'supertest';
import express from 'express';
import type { Request, Response } from 'express';
import { RestoreGate, isRestoreRequest } from './restoreGate';

/** exempt を常に false にした最小のアプリを組み立てる */
function buildApp(gate: RestoreGate) {
  const app = express();
  app.use(gate.middleware({ exempt: () => false }));
  app.get('/x', (_req, res) => res.status(200).json({ ok: true }));
  return app;
}

describe('RestoreGate', () => {
  it('開いているときは素通りし、終わったら in-flight が 0 に戻る', async () => {
    const gate = new RestoreGate();
    await request(buildApp(gate)).get('/x').expect(200);
    // 'close' イベントの発火を待つ（ポーリングでなく通知を待てる drain を使う）
    await expect(gate.drain(1000)).resolves.toBe(true);
    expect(gate.inFlight).toBe(0);
  });

  it('閉じたら 503 と文言を返す', async () => {
    const gate = new RestoreGate();
    gate.close();
    const res = await request(buildApp(gate)).get('/x');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: '復元中です。しばらく待ってからやり直してください' });
  });

  it('exempt に一致するリクエストは閉じていても通り、数えない', async () => {
    const gate = new RestoreGate();
    gate.close();
    const app = express();
    app.use(gate.middleware({ exempt: (req) => req.path === '/exempt' }));
    app.post('/exempt', (_req, res) => res.status(200).json({ ok: true }));
    await request(app).post('/exempt').expect(200);
    expect(gate.inFlight).toBe(0);
  });

  it('進行中の 1 本が終わるまで drain は解決せず、終わったら true を返す', async () => {
    const gate = new RestoreGate();
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const app = express();
    app.use(gate.middleware({ exempt: () => false }));
    app.get('/slow', (_req, res) => {
      held.then(() => res.status(200).end());
    });

    // supertest の Test は thenable で、`.then`/`.catch` を呼ぶまで実際には送信されない。
    // ここでは即座に `.then` を呼んで送信を確定させつつ、完了待ち用の Promise として使う
    const reqPromise = request(app)
      .get('/slow')
      .then((res) => res);
    // ハンドラに到達し in-flight が積まれるのを待つ
    await new Promise((r) => setTimeout(r, 20));
    expect(gate.inFlight).toBe(1);

    let drainSettled = false;
    const drainPromise = gate.drain(1000).then((ok) => {
      drainSettled = true;
      return ok;
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(drainSettled).toBe(false);

    release();
    await reqPromise;
    await expect(drainPromise).resolves.toBe(true);
  });

  it('終わらないリクエストがあると drain(50) は false を返し、ゲートは閉じたまま', async () => {
    const gate = new RestoreGate();
    const app = express();
    app.use(gate.middleware({ exempt: () => false }));
    app.get('/hang', () => {
      /* 意図的に応答を返さない */
    });

    const pending = request(app).get('/hang');
    const suppressed = pending.catch(() => {});
    await new Promise((r) => setTimeout(r, 20));
    gate.close();

    await expect(gate.drain(50)).resolves.toBe(false);
    expect(gate.isClosed).toBe(true);

    // 後始末: ハングしたリクエストを切断する（未処理のソケットを残さない）
    pending.abort();
    await suppressed;
  });

  it('close は 2 回目に false を返す', () => {
    const gate = new RestoreGate();
    expect(gate.close()).toBe(true);
    expect(gate.close()).toBe(false);
  });

  it('open すると再び閉じられる', () => {
    const gate = new RestoreGate();
    gate.close();
    gate.open();
    expect(gate.isClosed).toBe(false);
    expect(gate.close()).toBe(true);
  });

  it('close イベントが 2 回来ても二重に減らさない（res.once による保証の確認）', () => {
    const gate = new RestoreGate();
    const events = new EventEmitter();
    const res = Object.assign(events, {
      status: () => res,
      json: () => res
    }) as unknown as Response;
    const req = { method: 'GET', path: '/x' } as unknown as Request;
    const next = vi.fn();

    gate.middleware({ exempt: () => false })(req, res, next);
    expect(gate.inFlight).toBe(1);
    events.emit('close');
    events.emit('close');
    expect(gate.inFlight).toBe(0);
    expect(next).toHaveBeenCalledTimes(1);
  });
});

describe('isRestoreRequest', () => {
  it('POST /backups/restore は true', () => {
    expect(isRestoreRequest({ method: 'POST', path: '/backups/restore' })).toBe(true);
  });

  it('POST /backups/<1セグメント>/restore は true', () => {
    expect(isRestoreRequest({ method: 'POST', path: '/backups/ta-backup-x.db/restore' })).toBe(
      true
    );
  });

  it('GET は false', () => {
    expect(isRestoreRequest({ method: 'GET', path: '/backups/restore' })).toBe(false);
  });

  it('/backups は false', () => {
    expect(isRestoreRequest({ method: 'POST', path: '/backups' })).toBe(false);
  });

  it('/backups/x は false', () => {
    expect(isRestoreRequest({ method: 'POST', path: '/backups/x' })).toBe(false);
  });

  it('/backups/a/b/restore（2セグメント）は false', () => {
    expect(isRestoreRequest({ method: 'POST', path: '/backups/a/b/restore' })).toBe(false);
  });
});
