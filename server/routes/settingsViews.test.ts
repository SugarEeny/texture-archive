// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { errorHandler } from '../middleware/errorHandler';
import { createSettingsViewsRouter } from './settings/views';
import { defaultContentsView } from '../helpers/appSettings';
import type { CustomView } from '../helpers/appSettings';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../test/stubAuth';
import { writeUserSetting } from '../helpers/userSettings/store';

// カスタムビューは v15 でユーザー個人の設定になった（UserSetting テーブル）
const testDbPath = path.resolve(__dirname, '../../prisma/test45.db');
const db = createDb(`file:${testDbPath}`);

const OTHER = 'views-other-user';

let app: express.Application;

const validView: CustomView = {
  id: 'view-1',
  name: '未読の漫画',
  icon: 'list-filter',
  query: 'ct=manga&sort=rating:desc',
  view: { ...defaultContentsView }
};

const clean = async () => {
  await db.userSetting.deleteMany();
  await db.user.deleteMany();
};

beforeEach(async () => {
  await clean();
  await ensureTestUser(db);
  await ensureTestUser(db, OTHER);
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createSettingsViewsRouter(db));
  app.use(errorHandler);
});

afterEach(clean);

describe('GET /api/settings/views', () => {
  it('ファイル無し: 空配列を返す', async () => {
    const res = await request(app).get('/api/settings/views');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('書き込み済みの値を返す', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'views', [validView]);
    const res = await request(app).get('/api/settings/views');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([validView]);
  });
});

describe('PUT /api/settings/views', () => {
  it('成功: 200 + 保存したビューを返し 永続化される', async () => {
    const res = await request(app).put('/api/settings/views').send([validView]);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([validView]);

    const getRes = await request(app).get('/api/settings/views');
    expect(getRes.body).toEqual([validView]);
  });

  it('配列を丸ごと差し替える（削除は消えた要素として表現される）', async () => {
    await request(app)
      .put('/api/settings/views')
      .send([validView, { ...validView, id: 'view-2', name: '今月買ったもの' }]);
    const res = await request(app).put('/api/settings/views').send([validView]);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].id).toBe('view-1');
  });

  it('空配列は有効', async () => {
    const res = await request(app).put('/api/settings/views').send([]);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  // 方式Aの核心。他ユーザーのカスタムビューを書き換えない
  it('他ユーザーのカスタムビューに影響しない', async () => {
    await writeUserSetting(db, OTHER, 'views', [{ ...validView, id: 'other-view' }]);
    await request(app).put('/api/settings/views').send([validView]);

    const theirs = await db.userSetting.findUnique({
      where: { userId_key: { userId: OTHER, key: 'views' } }
    });
    expect(JSON.parse(theirs!.value)[0].id).toBe('other-view');
  });

  it('name が空文字 → 400', async () => {
    const res = await request(app)
      .put('/api/settings/views')
      .send([{ ...validView, name: '' }]);
    expect(res.status).toBe(400);
  });

  it('表示設定が不正 → 400', async () => {
    const res = await request(app)
      .put('/api/settings/views')
      .send([{ ...validView, view: { ...defaultContentsView, viewMode: 'unknown' } }]);
    expect(res.status).toBe(400);
  });

  it('配列でなく単体オブジェクトを送ると 400', async () => {
    const res = await request(app).put('/api/settings/views').send(validView);
    expect(res.status).toBe(400);
  });

  it('query は素通し（未知のキーが混ざっていても保存はされる。ホワイトリストは書き込み側の責務）', async () => {
    const res = await request(app)
      .put('/api/settings/views')
      .send([{ ...validView, query: 'ct=manga&unknown=1' }]);
    expect(res.status).toBe(200);
    expect(res.body[0].query).toBe('ct=manga&unknown=1');
  });
});
