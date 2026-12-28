// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { errorHandler } from '../middleware/errorHandler';
import { createSettingsDuplicatesRouter } from './settings/duplicates';
import { defaultAppSettings } from '../helpers/appSettings';
import { stubAuth } from '../test/stubAuth';

let app: express.Application;
let userApp: express.Application;
let dataDir: string;
const tmpDirs: string[] = [];

function buildApp(role: 'admin' | 'user') {
  const a = express();
  a.use(express.json());
  a.use(stubAuth({ role }));
  a.use('/api', createSettingsDuplicatesRouter(dataDir));
  a.use(errorHandler);
  return a;
}

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-settings-duplicates-'));
  tmpDirs.push(dataDir);
  app = buildApp('admin');
  userApp = buildApp('user');
});

afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('GET /api/settings/duplicates', () => {
  it('ファイル無し: 既定（指紋計算は全種別 ON）を返す', async () => {
    const res = await request(app).get('/api/settings/duplicates');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(defaultAppSettings.duplicates);
    expect(res.body.fingerprintOnUpload).toEqual({ image: true, video: true, audio: true });
  });

  it('GET は admin でなくても読める（表示用）', async () => {
    const res = await request(userApp).get('/api/settings/duplicates');
    expect(res.status).toBe(200);
  });
});

describe('PUT /api/settings/duplicates', () => {
  it('種別ごとの ON/OFF を保存し読み返せる', async () => {
    const put = await request(app)
      .put('/api/settings/duplicates')
      .send({ fingerprintOnUpload: { image: true, video: false, audio: false } });
    expect(put.status).toBe(200);
    expect(put.body.fingerprintOnUpload).toEqual({ image: true, video: false, audio: false });

    const get = await request(app).get('/api/settings/duplicates');
    expect(get.body.fingerprintOnUpload).toEqual({ image: true, video: false, audio: false });
  });

  it('他トップレベルキー（video 等）を保持したまま duplicates のみ更新', async () => {
    await request(app)
      .put('/api/settings/duplicates')
      .send({ fingerprintOnUpload: { image: false, video: true, audio: true } });
    const raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8'));
    // キー追加だけなので version は 15 のまま据え置き
    expect(raw.version).toBe(15);
    expect(raw.video.preferredCodec).toBe('h264');
    expect(raw.duplicates.fingerprintOnUpload.image).toBe(false);
  });

  it('種別キーが欠けていても既定 ON で補完される（旧世代クライアントの PUT を弾かない）', async () => {
    const res = await request(app)
      .put('/api/settings/duplicates')
      .send({ fingerprintOnUpload: { video: false } });
    expect(res.status).toBe(200);
    expect(res.body.fingerprintOnUpload).toEqual({ image: true, video: false, audio: true });
  });

  it('boolean 以外は 400', async () => {
    const res = await request(app)
      .put('/api/settings/duplicates')
      .send({ fingerprintOnUpload: { image: 'yes', video: true, audio: true } });
    expect(res.status).toBe(400);
  });

  // 効かないキーを黙って受けると「設定したのに変わらない」になるため .strict()
  it('未知のキーは 400（strict）', async () => {
    const res = await request(app)
      .put('/api/settings/duplicates')
      .send({ fingerprintOnUpload: { image: true, video: true, audio: true }, threshold: 8 });
    expect(res.status).toBe(400);
  });

  it('admin でない場合は 403（サーバー全体の設定）', async () => {
    const res = await request(userApp)
      .put('/api/settings/duplicates')
      .send({ fingerprintOnUpload: { image: false, video: false, audio: false } });
    expect(res.status).toBe(403);

    // 拒否された PUT が保存されていないこと
    const get = await request(app).get('/api/settings/duplicates');
    expect(get.body.fingerprintOnUpload).toEqual({ image: true, video: true, audio: true });
  });
});
