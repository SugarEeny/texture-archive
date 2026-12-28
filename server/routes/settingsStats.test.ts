// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import type { RequestHandler } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { errorHandler } from '../middleware/errorHandler';
import { createSettingsStatsRouter } from './settings/stats';
import { defaultAppSettings } from '../helpers/appSettings';
import { defaultUserSettings } from '../helpers/userSettings/schema';
import { writeUserSetting } from '../helpers/userSettings/store';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../test/stubAuth';

// userSetting / user を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test60.db');
const db = createDb(`file:${testDbPath}`);

/** role='user' の一般ユーザー。方式Aの「個人設定は自分で変えられる」を検証する */
const PLAIN_USER = 'stats-plain-user';
const OTHER = 'stats-other-user';

let dataDir: string;
const tmpDirs: string[] = [];

const buildApp = (auth: RequestHandler) => {
  const a = express();
  a.use(express.json());
  a.use(auth);
  a.use('/api', createSettingsStatsRouter(dataDir, db));
  a.use(errorHandler);
  return a;
};

/** 既定は admin（stubAuth の既定ロール） */
let app: express.Application;
/** role='user' のアプリ。全体設定は触れず個人設定だけ書ける想定 */
let userApp: express.Application;

const clean = async () => {
  await db.userSetting.deleteMany();
  await db.user.deleteMany();
};

beforeEach(async () => {
  await clean();
  await ensureTestUser(db);
  await ensureTestUser(db, PLAIN_USER, 'user');
  await ensureTestUser(db, OTHER, 'user');
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-settings-stats-'));
  tmpDirs.push(dataDir);
  app = buildApp(stubAuth());
  userApp = buildApp(stubAuth({ id: PLAIN_USER, role: 'user' }));
});

afterEach(async () => {
  await clean();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

const readSettingsFile = () =>
  JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8'));

describe('GET /api/settings/stats（サーバー全体）', () => {
  it('ファイル無し: 既定の stats 設定を返す', async () => {
    const res = await request(app).get('/api/settings/stats');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(defaultAppSettings.stats);
  });

  // 集計結果の見え方に関わるので表示用に全員へ返す（変更だけ admin 限定）
  it('role=user でも取得できる', async () => {
    const res = await request(userApp).get('/api/settings/stats');
    expect(res.status).toBe(200);
    expect(res.body.dayBoundaryHour).toBe(defaultAppSettings.stats.dayBoundaryHour);
  });
});

describe('PUT /api/settings/stats（サーバー全体・admin 限定）', () => {
  it('保存して読み返せる', async () => {
    const put = await request(app)
      .put('/api/settings/stats')
      .send({ ...defaultAppSettings.stats, dayBoundaryHour: 0, tzOffsetMinutes: 0 });
    expect(put.status).toBe(200);
    expect(put.body.dayBoundaryHour).toBe(0);

    const get = await request(app).get('/api/settings/stats');
    expect(get.body.dayBoundaryHour).toBe(0);
    expect(get.body.tzOffsetMinutes).toBe(0);
  });

  it('他トップレベルキー（video / completionLists）を保持したまま stats のみ更新', async () => {
    await request(app)
      .put('/api/settings/stats')
      .send({ ...defaultAppSettings.stats, dayBoundaryHour: 6 });
    const raw = readSettingsFile();
    // キー追加だけなので version は 15 のまま
    expect(raw.version).toBe(15);
    expect(raw.stats.dayBoundaryHour).toBe(6);
    expect(raw.video).toEqual(defaultAppSettings.video);
    expect(raw.completionLists).toEqual(defaultAppSettings.completionLists);
  });

  it('空 body でも既定値で補完されて 200（stats を知らない世代の PUT を弾かない）', async () => {
    const res = await request(app).put('/api/settings/stats').send({});
    expect(res.status).toBe(200);
    expect(res.body).toEqual(defaultAppSettings.stats);
  });

  it('種別ごとの閾値 / アイドル上限を更新できる', async () => {
    const res = await request(app)
      .put('/api/settings/stats')
      .send({
        ...defaultAppSettings.stats,
        readThresholdIndex: { ...defaultAppSettings.stats.readThresholdIndex, manga: 3 },
        idleLimitMs: { ...defaultAppSettings.stats.idleLimitMs, novel: 60_000 }
      });
    expect(res.status).toBe(200);
    expect(res.body.readThresholdIndex.manga).toBe(3);
    expect(res.body.idleLimitMs.novel).toBe(60_000);
  });

  // 時間バケットでは 04:30 のような半端な境界を表現できない
  it('小数・範囲外の dayBoundaryHour は 400', async () => {
    for (const hour of [4.5, -1, 24]) {
      const res = await request(app).put('/api/settings/stats').send({ dayBoundaryHour: hour });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Invalid stats settings');
      expect(Array.isArray(res.body.issues)).toBe(true);
    }
  });

  it('範囲外の閾値・未知の種別キーは 400', async () => {
    const bad = await request(app)
      .put('/api/settings/stats')
      .send({ readThresholdIndex: { manga: 9 } });
    expect(bad.status).toBe(400);

    const unknown = await request(app)
      .put('/api/settings/stats')
      .send({ idleLimitMs: { game: 60_000 } });
    expect(unknown.status).toBe(400);
  });

  it('余分なトップレベルキーは 400（strict）', async () => {
    const res = await request(app)
      .put('/api/settings/stats')
      .send({ ...defaultAppSettings.stats, enabled: true });
    expect(res.status).toBe(400);
  });

  it('PUT 失敗時に保存済みの値は変わらない', async () => {
    await request(app)
      .put('/api/settings/stats')
      .send({ ...defaultAppSettings.stats, dayBoundaryHour: 7 });
    await request(app).put('/api/settings/stats').send({ dayBoundaryHour: 99 });

    const get = await request(app).get('/api/settings/stats');
    expect(get.body.dayBoundaryHour).toBe(7);
  });

  // 全体設定と個人設定を同一パスに置くと、この admin 限定が崩れる。だからパスを分けている
  it('role=user の PUT は 403 で、設定ファイルも作られない', async () => {
    const res = await request(userApp)
      .put('/api/settings/stats')
      .send({ ...defaultAppSettings.stats, dayBoundaryHour: 0 });
    expect(res.status).toBe(403);
    expect(fs.existsSync(path.join(dataDir, 'settings.json'))).toBe(false);
  });
});

describe('GET /api/settings/user-stats（ユーザー個人）', () => {
  it('未保存なら既定値（記録 ON）を返す', async () => {
    const res = await request(userApp).get('/api/settings/user-stats');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(defaultUserSettings.stats);
  });

  it('未保存のユーザーには行を作らない', async () => {
    await request(userApp).get('/api/settings/user-stats');
    expect(await db.userSetting.count({ where: { userId: PLAIN_USER } })).toBe(0);
  });

  it('書き込み済みの値を返す', async () => {
    await writeUserSetting(db, PLAIN_USER, 'stats', {
      recordViewSessions: false,
      recordTransfer: false
    });
    const res = await request(userApp).get('/api/settings/user-stats');
    expect(res.body).toEqual({ recordViewSessions: false, recordTransfer: false });
  });
});

describe('PUT /api/settings/user-stats（ユーザー個人）', () => {
  // 方式Aの核心。writeGuard のアローリスト漏れ / 別スキーマでの parse があるとここが落ちる
  it('role=user が自分の記録設定を変更できる（200 + 永続化）', async () => {
    const put = await request(userApp)
      .put('/api/settings/user-stats')
      .send({ recordViewSessions: false, recordTransfer: true });
    expect(put.status).toBe(200);
    expect(put.body).toEqual({ recordViewSessions: false, recordTransfer: true });

    const get = await request(userApp).get('/api/settings/user-stats');
    expect(get.body.recordViewSessions).toBe(false);
  });

  it('個人設定の PUT は settings.json（全体設定）を触らない', async () => {
    await request(userApp)
      .put('/api/settings/user-stats')
      .send({ recordViewSessions: false, recordTransfer: false });
    expect(fs.existsSync(path.join(dataDir, 'settings.json'))).toBe(false);
  });

  it('他ユーザーの記録設定に影響しない', async () => {
    await writeUserSetting(db, OTHER, 'stats', {
      recordViewSessions: true,
      recordTransfer: false
    });
    await request(userApp)
      .put('/api/settings/user-stats')
      .send({ recordViewSessions: false, recordTransfer: true });

    const row = await db.userSetting.findUnique({
      where: { userId_key: { userId: OTHER, key: 'stats' } }
    });
    expect(JSON.parse(row!.value)).toEqual({ recordViewSessions: true, recordTransfer: false });
  });

  it('admin も自分の個人設定として書ける（全体設定とは別行）', async () => {
    const res = await request(app)
      .put('/api/settings/user-stats')
      .send({ recordViewSessions: false, recordTransfer: false });
    expect(res.status).toBe(200);
    expect(await db.userSetting.count({ where: { userId: TEST_USER_ID, key: 'stats' } })).toBe(1);
  });

  it('部分指定でも既定で補完される', async () => {
    const res = await request(userApp)
      .put('/api/settings/user-stats')
      .send({ recordTransfer: false });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ recordViewSessions: true, recordTransfer: false });
  });

  it('不正値は 400 + issues', async () => {
    const res = await request(userApp)
      .put('/api/settings/user-stats')
      .send({ recordViewSessions: 'yes' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid user stats settings');
    expect(Array.isArray(res.body.issues)).toBe(true);
  });

  it('余分キーは 400（strict）', async () => {
    const res = await request(userApp)
      .put('/api/settings/user-stats')
      .send({ ...defaultUserSettings.stats, extra: 1 });
    expect(res.status).toBe(400);
  });

  it('PUT 失敗時に保存済みの値は変わらない', async () => {
    await request(userApp)
      .put('/api/settings/user-stats')
      .send({ recordViewSessions: false, recordTransfer: false });
    await request(userApp).put('/api/settings/user-stats').send({ recordViewSessions: 1 });

    const get = await request(userApp).get('/api/settings/user-stats');
    expect(get.body).toEqual({ recordViewSessions: false, recordTransfer: false });
  });
});
