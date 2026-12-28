// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { errorHandler } from '../middleware/errorHandler';
import { createSettingsUploadsRouter } from './settings/uploads';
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
  a.use('/api', createSettingsUploadsRouter(dataDir));
  a.use(errorHandler);
  return a;
}

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-settings-uploads-'));
  tmpDirs.push(dataDir);
  app = buildApp('admin');
  userApp = buildApp('user');
});

afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('GET /api/settings/uploads', () => {
  it('ファイル無し: 既定（50 GiB / 予約 1 GiB）を返す', async () => {
    const res = await request(app).get('/api/settings/uploads');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(defaultAppSettings.uploads);
    expect(res.body.maxFileBytes).toBe(50 * 1024 * 1024 * 1024);
    expect(res.body.diskReserveBytes).toBe(1024 * 1024 * 1024);
    expect(res.body.inboxFilesTotalBytes).toBe(64 * 1024 * 1024 * 1024);
  });

  it('GET は admin でなくても読める（表示用）', async () => {
    const res = await request(userApp).get('/api/settings/uploads');
    expect(res.status).toBe(200);
  });
});

describe('PUT /api/settings/uploads', () => {
  it('上限・予約を保存し読み返せる', async () => {
    const put = await request(app)
      .put('/api/settings/uploads')
      .send({ maxFileBytes: 10 * 1024 * 1024 * 1024, diskReserveBytes: 2 * 1024 * 1024 * 1024 });
    expect(put.status).toBe(200);
    expect(put.body).toEqual({
      maxFileBytes: 10 * 1024 * 1024 * 1024,
      diskReserveBytes: 2 * 1024 * 1024 * 1024,
      inboxFilesTotalBytes: 64 * 1024 * 1024 * 1024,
      inboxMainKindOrder: defaultAppSettings.uploads.inboxMainKindOrder,
      inboxVariantContentTypes: defaultAppSettings.uploads.inboxVariantContentTypes,
      taskHistoryRetentionDays: 365
    });

    const get = await request(app).get('/api/settings/uploads');
    expect(get.body).toEqual(put.body);
  });

  it('作品ファイル全体の上限を PUT → GET の往復で保存し読み返せる', async () => {
    const body = {
      maxFileBytes: 10 * 1024 * 1024 * 1024,
      diskReserveBytes: 2 * 1024 * 1024 * 1024,
      inboxFilesTotalBytes: 100 * 1024 * 1024 * 1024
    };
    const put = await request(app).put('/api/settings/uploads').send(body);
    expect(put.status).toBe(200);
    expect(put.body).toEqual({
      ...body,
      inboxMainKindOrder: defaultAppSettings.uploads.inboxMainKindOrder,
      inboxVariantContentTypes: defaultAppSettings.uploads.inboxVariantContentTypes,
      taskHistoryRetentionDays: 365
    });

    const get = await request(app).get('/api/settings/uploads');
    expect(get.body).toEqual(put.body);
  });

  it('履歴の保持日数は範囲外・小数が 400、範囲内は往復で保存される', async () => {
    const base = {
      maxFileBytes: 10 * 1024 * 1024 * 1024,
      diskReserveBytes: 2 * 1024 * 1024 * 1024
    };
    for (const bad of [0, 3651, 1.5]) {
      const res = await request(app)
        .put('/api/settings/uploads')
        .send({ ...base, taskHistoryRetentionDays: bad });
      expect(res.status).toBe(400);
    }
    const put = await request(app)
      .put('/api/settings/uploads')
      .send({ ...base, taskHistoryRetentionDays: 90 });
    expect(put.status).toBe(200);
    const get = await request(app).get('/api/settings/uploads');
    expect(get.body.taskHistoryRetentionDays).toBe(90);
  });

  it('作品ファイル全体の上限は 1 MiB 未満・1 TiB 超・整数以外が 400', async () => {
    const base = {
      maxFileBytes: 10 * 1024 * 1024 * 1024,
      diskReserveBytes: 2 * 1024 * 1024 * 1024
    };
    for (const bad of [1024, 1024 * 1024 * 1024 * 1024 + 1, 1024 * 1024 + 0.5]) {
      const res = await request(app)
        .put('/api/settings/uploads')
        .send({ ...base, inboxFilesTotalBytes: bad });
      expect(res.status).toBe(400);
    }
  });

  it('本体の優先順と差分の作品形式を PUT → GET の往復で保存し読み返せる', async () => {
    const body = {
      maxFileBytes: 10 * 1024 * 1024 * 1024,
      diskReserveBytes: 2 * 1024 * 1024 * 1024,
      inboxFilesTotalBytes: 100 * 1024 * 1024 * 1024,
      inboxMainKindOrder: ['audio', 'images', 'video', 'text', 'other'],
      inboxVariantContentTypes: { images: 'manga', audio: 'audio' },
      taskHistoryRetentionDays: 30
    };
    const put = await request(app).put('/api/settings/uploads').send(body);
    expect(put.status).toBe(200);
    expect(put.body).toEqual(body);
    const get = await request(app).get('/api/settings/uploads');
    expect(get.body).toEqual(body);
  });

  it('優先順・差分の作品形式を知らない古い PUT は既定で埋まる', async () => {
    const res = await request(app)
      .put('/api/settings/uploads')
      .send({ maxFileBytes: 10 * 1024 * 1024 * 1024 });
    expect(res.status).toBe(200);
    expect(res.body.inboxMainKindOrder).toEqual(['images', 'video', 'audio', 'text', 'other']);
    expect(res.body.inboxVariantContentTypes).toEqual({ images: 'cg', audio: 'voice' });
  });

  it('優先順の重複・未知の kind、差分の作品形式の候補外は 400', async () => {
    const bads = [
      { inboxMainKindOrder: ['images', 'images'] },
      { inboxMainKindOrder: ['images', 'movie'] },
      { inboxVariantContentTypes: { images: 'voice', audio: 'voice' } },
      { inboxVariantContentTypes: { images: 'cg', audio: 'manga' } }
    ];
    for (const bad of bads) {
      const res = await request(app).put('/api/settings/uploads').send(bad);
      expect(res.status).toBe(400);
    }
  });

  it('他トップレベルキー（video 等）を保持したまま uploads のみ更新', async () => {
    await request(app)
      .put('/api/settings/uploads')
      .send({ maxFileBytes: 10 * 1024 * 1024 * 1024, diskReserveBytes: 2 * 1024 * 1024 * 1024 });
    const raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8'));
    // キー追加だけなので version は 15 のまま据え置き
    expect(raw.version).toBe(15);
    expect(raw.video.preferredCodec).toBe('h264');
    expect(raw.uploads.maxFileBytes).toBe(10 * 1024 * 1024 * 1024);
  });

  it('キーが欠けていても既定で補完される（旧世代クライアントの PUT を弾かない）', async () => {
    const res = await request(app)
      .put('/api/settings/uploads')
      .send({ maxFileBytes: 10 * 1024 * 1024 * 1024 });
    expect(res.status).toBe(200);
    // 古い形（作品ファイル全体の上限を知らない PUT）でも既定の 64 GiB で埋まる
    expect(res.body).toEqual({
      maxFileBytes: 10 * 1024 * 1024 * 1024,
      diskReserveBytes: 1024 * 1024 * 1024,
      inboxFilesTotalBytes: 64 * 1024 * 1024 * 1024,
      inboxMainKindOrder: defaultAppSettings.uploads.inboxMainKindOrder,
      inboxVariantContentTypes: defaultAppSettings.uploads.inboxVariantContentTypes,
      taskHistoryRetentionDays: 365
    });
  });

  it('下限（1 MiB）未満は 400', async () => {
    const res = await request(app)
      .put('/api/settings/uploads')
      .send({ maxFileBytes: 1024, diskReserveBytes: 1024 * 1024 * 1024 });
    expect(res.status).toBe(400);
  });

  it('上限（1 TiB）超過は 400', async () => {
    const res = await request(app)
      .put('/api/settings/uploads')
      .send({ maxFileBytes: 1024 * 1024 * 1024 * 1024 + 1, diskReserveBytes: 1024 * 1024 * 1024 });
    expect(res.status).toBe(400);
  });

  it('整数以外は 400', async () => {
    const res = await request(app)
      .put('/api/settings/uploads')
      .send({ maxFileBytes: 1024 * 1024 + 0.5, diskReserveBytes: 1024 * 1024 * 1024 });
    expect(res.status).toBe(400);
  });

  // 効かないキーを黙って受けると「設定したのに変わらない」になるため .strict()
  it('未知のキーは 400（strict）', async () => {
    const res = await request(app)
      .put('/api/settings/uploads')
      .send({
        maxFileBytes: 10 * 1024 * 1024 * 1024,
        diskReserveBytes: 1024 * 1024 * 1024,
        threshold: 8
      });
    expect(res.status).toBe(400);
  });

  it('admin でない場合は 403（サーバー全体の設定）', async () => {
    const res = await request(userApp)
      .put('/api/settings/uploads')
      .send({ maxFileBytes: 10 * 1024 * 1024 * 1024, diskReserveBytes: 2 * 1024 * 1024 * 1024 });
    expect(res.status).toBe(403);

    // 拒否された PUT が保存されていないこと
    const get = await request(app).get('/api/settings/uploads');
    expect(get.body).toEqual(defaultAppSettings.uploads);
  });
});
