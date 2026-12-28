// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { errorHandler } from '../middleware/errorHandler';
import { createSettingsImageImportRouter } from './settings/imageImport';
import { defaultAppSettings, readAppSettings, writeAppSettings } from '../helpers/appSettings';
import { stubAuth } from '../test/stubAuth';

let app: express.Application;
let userApp: express.Application;
let dataDir: string;
const tmpDirs: string[] = [];

function buildApp(role: 'admin' | 'user') {
  const a = express();
  a.use(express.json());
  a.use(stubAuth({ role }));
  a.use('/api', createSettingsImageImportRouter(dataDir));
  a.use(errorHandler);
  return a;
}

const custom = {
  icon: { resize: { enabled: true, maxSize: 256 }, webp: { enabled: false, quality: 80 } },
  banner: { resize: { enabled: false, maxSize: 1600 }, webp: { enabled: true, quality: 70 } }
};

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-settings-image-import-'));
  tmpDirs.push(dataDir);
  app = buildApp('admin');
  userApp = buildApp('user');
});

afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('GET /api/settings/image-import', () => {
  it('ファイル無し: すべて OFF の既定を返す', async () => {
    const res = await request(app).get('/api/settings/image-import');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(defaultAppSettings.imageImport);
    expect(res.body.icon.resize.enabled).toBe(false);
  });

  it('GET は admin でなくても読める（表示用）', async () => {
    const res = await request(userApp).get('/api/settings/image-import');
    expect(res.status).toBe(200);
  });
});

describe('PUT /api/settings/image-import', () => {
  it('保存して読み返せる', async () => {
    const put = await request(app).put('/api/settings/image-import').send(custom);
    expect(put.status).toBe(200);
    expect(put.body).toEqual(custom);
    const get = await request(app).get('/api/settings/image-import');
    expect(get.body).toEqual(custom);
  });

  it('他のキー（uploads 等）は残る', async () => {
    const base = await readAppSettings(dataDir);
    await writeAppSettings(dataDir, {
      ...base,
      uploads: { ...base.uploads, maxFileBytes: 10 * 1024 * 1024 * 1024 }
    });
    await request(app).put('/api/settings/image-import').send(custom);
    const after = await readAppSettings(dataDir);
    expect(after.uploads.maxFileBytes).toBe(10 * 1024 * 1024 * 1024);
    expect(after.imageImport).toEqual(custom);
    expect(after.version).toBe(15);
  });

  it('admin 以外は 403 で、保存されない', async () => {
    const res = await request(userApp).put('/api/settings/image-import').send(custom);
    expect(res.status).toBe(403);
    const get = await request(app).get('/api/settings/image-import');
    expect(get.body).toEqual(defaultAppSettings.imageImport);
  });

  it('範囲外・小数・未知キーは 400', async () => {
    const bad = [
      { ...custom, icon: { ...custom.icon, resize: { enabled: true, maxSize: 63 } } },
      { ...custom, icon: { ...custom.icon, resize: { enabled: true, maxSize: 8193 } } },
      { ...custom, banner: { ...custom.banner, webp: { enabled: true, quality: 0 } } },
      { ...custom, banner: { ...custom.banner, webp: { enabled: true, quality: 101 } } },
      { ...custom, icon: { ...custom.icon, resize: { enabled: true, maxSize: 512.5 } } },
      { ...custom, extra: 1 },
      { ...custom, icon: { ...custom.icon, extra: 1 } }
    ];
    for (const body of bad) {
      const res = await request(app).put('/api/settings/image-import').send(body);
      expect(res.status).toBe(400);
    }
    const get = await request(app).get('/api/settings/image-import');
    expect(get.body).toEqual(defaultAppSettings.imageImport);
  });
});
