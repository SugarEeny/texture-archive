// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { errorHandler } from '../middleware/errorHandler';
import { createSettingsContentsViewRouter } from './settings/contentsView';
import { defaultAppSettings } from '../helpers/appSettings';

let app: express.Application;
let dataDir: string;
const tmpDirs: string[] = [];

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-settings-contents-view-'));
  tmpDirs.push(dataDir);
  app = express();
  app.use(express.json());
  app.use('/api', createSettingsContentsViewRouter(dataDir));
  app.use(errorHandler);
});

afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

const validView = {
  mode: 'columns',
  columns: { sp: 2, tb: 3, pc: 5 },
  width: { basis: 'min', px: 280 }
};

describe('GET /api/settings/contents-view', () => {
  it('ファイル無し: 出荷時既定（列数モード 1/2/3・最小幅 280px）を返す', async () => {
    const res = await request(app).get('/api/settings/contents-view');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(defaultAppSettings.contentsView);
  });

  it('ファイル無し: 表示形式の既定は card', async () => {
    const res = await request(app).get('/api/settings/contents-view');
    expect(res.body.viewMode).toBe('card');
  });

  it('ファイル無し: サムネイルの表示方法の既定は cover', async () => {
    const res = await request(app).get('/api/settings/contents-view');
    expect(res.body.thumbnailFit).toBe('cover');
  });
});

describe('PUT /api/settings/contents-view', () => {
  it('列数を保存し読み返せる', async () => {
    const put = await request(app).put('/api/settings/contents-view').send(validView);
    expect(put.status).toBe(200);
    expect(put.body.columns.pc).toBe(5);

    const get = await request(app).get('/api/settings/contents-view');
    expect(get.body.columns).toEqual({ sp: 2, tb: 3, pc: 5 });
  });

  it('幅モード（最大幅）を保存し読み返せる', async () => {
    const put = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, mode: 'width', width: { basis: 'max', px: 320 } });
    expect(put.status).toBe(200);

    const get = await request(app).get('/api/settings/contents-view');
    expect(get.body.mode).toBe('width');
    expect(get.body.width).toEqual({ basis: 'max', px: 320 });
  });

  it('他トップレベルキー（viewer 等）を保持したまま contentsView のみ更新', async () => {
    await request(app).put('/api/settings/contents-view').send(validView);
    const raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8'));
    expect(raw.version).toBe(15);
    expect(raw.contentsView.columns.pc).toBe(5);
    // viewer は v15 でユーザー個人の設定へ移動したのでファイルには無い
    expect(raw.viewer).toBeUndefined();
    expect(raw.video).toEqual(defaultAppSettings.video);
  });

  it('列数が範囲外（0 / 11）は 400', async () => {
    const zero = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, columns: { sp: 0, tb: 3, pc: 5 } });
    expect(zero.status).toBe(400);

    const over = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, columns: { sp: 1, tb: 3, pc: 11 } });
    expect(over.status).toBe(400);
  });

  it('幅が範囲外（119px / 801px）は 400', async () => {
    const under = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, width: { basis: 'min', px: 119 } });
    expect(under.status).toBe(400);

    const over = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, width: { basis: 'max', px: 801 } });
    expect(over.status).toBe(400);
  });

  it('未知のモード・未知のキーは 400（.strict()）', async () => {
    const badMode = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, mode: 'auto' });
    expect(badMode.status).toBe(400);

    const extraKey = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, gap: 8 });
    expect(extraKey.status).toBe(400);
  });

  it('表示形式（list / compact）を保存し読み返せる', async () => {
    const putList = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, viewMode: 'list' });
    expect(putList.status).toBe(200);
    expect(putList.body.viewMode).toBe('list');

    const putCompact = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, viewMode: 'compact' });
    expect(putCompact.status).toBe(200);

    const get = await request(app).get('/api/settings/contents-view');
    expect(get.body.viewMode).toBe('compact');
  });

  it('未知の表示形式は 400', async () => {
    const res = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, viewMode: 'grid' });
    expect(res.status).toBe(400);
  });

  it('サムネイルの表示方法（contain）を保存し読み返せる', async () => {
    const put = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, thumbnailFit: 'contain' });
    expect(put.status).toBe(200);
    expect(put.body.thumbnailFit).toBe('contain');

    const get = await request(app).get('/api/settings/contents-view');
    expect(get.body.thumbnailFit).toBe('contain');
  });

  it('未知のサムネイルの表示方法は 400', async () => {
    const res = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, thumbnailFit: 'fill' });
    expect(res.status).toBe(400);
  });

  it('thumbnailFit を省略した PUT も通り cover で補完される（旧クライアント互換）', async () => {
    const put = await request(app).put('/api/settings/contents-view').send(validView);
    expect(put.status).toBe(200);
    expect(put.body.thumbnailFit).toBe('cover');
  });

  it('切り抜く位置を保存でき、省略した PUT は center で補完され、未知の値は 400', async () => {
    const put = (body: object) =>
      request(app)
        .put('/api/settings/contents-view')
        .send({ ...validView, ...body });
    expect((await put({ thumbnailPosition: 'top' })).body.thumbnailPosition).toBe('top');
    expect((await put({})).body.thumbnailPosition).toBe('center');
    expect((await put({ thumbnailPosition: 'bottom' })).status).toBe(400);
  });

  it('表示形式（tile）を保存し読み返せる', async () => {
    const put = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, viewMode: 'tile' });
    expect(put.status).toBe(200);
    expect(put.body.viewMode).toBe('tile');

    const get = await request(app).get('/api/settings/contents-view');
    expect(get.body.viewMode).toBe('tile');
  });

  it('tile を省略した PUT も通り出荷時既定で補完される（旧クライアント互換）', async () => {
    const put = await request(app).put('/api/settings/contents-view').send(validView);
    expect(put.status).toBe(200);
    expect(put.body.tile).toEqual(defaultAppSettings.contentsView.tile);
  });

  it('tile の設定（余白・角丸・タイトル/バッジ表示）を保存し読み返せる', async () => {
    const tile = {
      mode: 'width',
      columns: { sp: 3, tb: 4, pc: 6 },
      width: { basis: 'max', px: 200 },
      gapPx: 12,
      radius: 'lg',
      showTitle: false,
      showBadge: false
    };
    const put = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, tile });
    expect(put.status).toBe(200);
    expect(put.body.tile).toEqual(tile);

    const get = await request(app).get('/api/settings/contents-view');
    expect(get.body.tile).toEqual(tile);
  });

  it('tile.gapPx が範囲外（-1 / 33）は 400', async () => {
    const under = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, tile: { ...defaultAppSettings.contentsView.tile, gapPx: -1 } });
    expect(under.status).toBe(400);

    const over = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, tile: { ...defaultAppSettings.contentsView.tile, gapPx: 33 } });
    expect(over.status).toBe(400);
  });

  it('tile.radius の未知値は 400', async () => {
    const res = await request(app)
      .put('/api/settings/contents-view')
      .send({ ...validView, tile: { ...defaultAppSettings.contentsView.tile, radius: 'xl' } });
    expect(res.status).toBe(400);
  });
});
