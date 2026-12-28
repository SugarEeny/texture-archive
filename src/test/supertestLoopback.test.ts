// @vitest-environment node
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import express from 'express';

// supertest のサーバーは 127.0.0.1 限定で待ち受ける（7.3.2 から supertest 本体の挙動。それまでは自前の
// パッチで同じことをしていた）。全アドレス（::）で待ち受けると、macOS では外部プロセス（Tailscale 等）が
// 127.0.0.1 限定で使っているポートを割り当てられることがあり、supertest の 127.0.0.1 への要求がそちらへ
// 届いて無関係の 401 / タイムアウトで落ちていた（2026-09-25 に特定）。supertest を上げ下げしたときに
// この挙動が失われていないかをここで確かめる

/** 要求を受けたサーバーが待ち受けているアドレスを返すアプリ */
function whereAmI() {
  const app = express();
  app.get('/where', (req, res) => {
    const server = (req.socket as unknown as { server: { address(): { address: string } } }).server;
    res.json({ bound: server.address().address, local: req.socket.localAddress });
  });
  return app;
}

describe('supertest の待ち受け', () => {
  it('request(app) のサーバーは 127.0.0.1 で待ち受け、要求もそこへ届く', async () => {
    const res = await request(whereAmI()).get('/where');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ bound: '127.0.0.1', local: '127.0.0.1' });
  });

  it('request.agent(app) も同じ', async () => {
    const res = await request.agent(whereAmI()).get('/where');

    expect(res.body).toEqual({ bound: '127.0.0.1', local: '127.0.0.1' });
  });

  // 要求を送る前に組み立てる（query / set / send）書き方も今までどおり通る
  it('query と set を重ねても要求の組み立ては変わらない', async () => {
    const app = express();
    app.get('/echo', (req, res) => res.json({ q: req.query.q, h: req.get('x-test') }));

    const res = await request(app).get('/echo').query({ q: 'あ' }).set('x-test', '1');

    expect(res.body).toEqual({ q: 'あ', h: '1' });
  });
});
