// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { errorHandler } from '../middleware/errorHandler';
import { createSettingsCompletionListsRouter } from './settings/completionLists';
import { defaultAppSettings, writeAppSettings } from '../helpers/appSettings';
import type { CompletionList } from '../helpers/appSettings';
import { stubAuth } from '../test/stubAuth';

let app: express.Application;
let dataDir: string;
const tmpDirs: string[] = [];

const validList: CompletionList = {
  id: 'test-id',
  name: '同じシリーズ',
  relation: 'series',
  enabled: true,
  hideIfEmpty: true,
  showWhen: [],
  limit: 20
};

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-cl-settings-'));
  tmpDirs.push(dataDir);
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createSettingsCompletionListsRouter(dataDir));
  app.use(errorHandler);
});

afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('GET /api/settings/completion-lists', () => {
  it('ファイル無し: defaultAppSettings.completionLists を返す', async () => {
    const res = await request(app).get('/api/settings/completion-lists');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(defaultAppSettings.completionLists);
  });

  it('書き込み済みの値を返す', async () => {
    await writeAppSettings(dataDir, { ...defaultAppSettings, completionLists: [validList] });
    const res = await request(app).get('/api/settings/completion-lists');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].name).toBe('同じシリーズ');
  });
});

describe('PUT /api/settings/completion-lists', () => {
  it('成功: 200 + 保存したリストを返し settings.json に永続化される', async () => {
    const res = await request(app).put('/api/settings/completion-lists').send([validList]);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([validList]);

    const getRes = await request(app).get('/api/settings/completion-lists');
    expect(getRes.body).toEqual([validList]);
  });

  it('空配列は有効', async () => {
    const res = await request(app).put('/api/settings/completion-lists').send([]);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('他のトップレベルキーが保持される', async () => {
    await request(app).put('/api/settings/completion-lists').send([validList]);
    const raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8'));
    expect(raw.version).toBe(15);
    // viewer は v15 でユーザー個人の設定へ移動したのでファイルには無い
    expect(raw.viewer).toBeUndefined();
    expect(raw.video).toEqual(defaultAppSettings.video);
  });

  it('relation 不正値 → 400', async () => {
    const bad = { ...validList, relation: 'unknown' };
    const res = await request(app).put('/api/settings/completion-lists').send([bad]);
    expect(res.status).toBe(400);
  });

  it('name が空文字 → 400', async () => {
    const bad = { ...validList, name: '' };
    const res = await request(app).put('/api/settings/completion-lists').send([bad]);
    expect(res.status).toBe(400);
  });

  it('配列でなく単体オブジェクトを送ると 400', async () => {
    const res = await request(app).put('/api/settings/completion-lists').send(validList);
    expect(res.status).toBe(400);
  });
});
