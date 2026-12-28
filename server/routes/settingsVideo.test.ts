// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { errorHandler } from '../middleware/errorHandler';
import { createSettingsVideoRouter } from './settings/video';
import { defaultAppSettings } from '../helpers/appSettings';
import { stubAuth } from '../test/stubAuth';

let app: express.Application;
let dataDir: string;
const tmpDirs: string[] = [];

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-settings-video-'));
  tmpDirs.push(dataDir);
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createSettingsVideoRouter(dataDir));
  app.use(errorHandler);
});

afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('GET /api/settings/video', () => {
  it('ファイル無し: 既定の video 設定（preferredCodec=h264）を返す', async () => {
    const res = await request(app).get('/api/settings/video');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(defaultAppSettings.video);
  });
});

describe('PUT /api/settings/video', () => {
  it('preferredCodec を保存し読み返せる', async () => {
    const put = await request(app).put('/api/settings/video').send({ preferredCodec: 'hevc' });
    expect(put.status).toBe(200);
    expect(put.body.preferredCodec).toBe('hevc');

    const get = await request(app).get('/api/settings/video');
    expect(get.body.preferredCodec).toBe('hevc');
  });

  it('他トップレベルキー（viewer 等）を保持したまま video のみ更新', async () => {
    await request(app).put('/api/settings/video').send({ preferredCodec: 'av1' });
    const raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8'));
    expect(raw.version).toBe(15);
    expect(raw.video.preferredCodec).toBe('av1');
    // viewer は v15 でユーザー個人の設定へ移動したのでファイルには無い
    expect(raw.viewer).toBeUndefined();
  });

  it('不正なコーデックは 400', async () => {
    const res = await request(app).put('/api/settings/video').send({ preferredCodec: 'vp9' });
    expect(res.status).toBe(400);
  });
});
