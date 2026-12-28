// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { errorHandler } from '../middleware/errorHandler';
import { createSettingsViewerRouter } from './settings/viewer';
import { defaultTextViewerSurface } from '../helpers/appSettings';
import type { ViewerSettings } from '../helpers/appSettings';
import { defaultViewerSettings } from '../helpers/appSettings/defaults';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../test/stubAuth';
import { writeUserSetting } from '../helpers/userSettings/store';

// ビューア設定は v15 でユーザー個人の設定になった（UserSetting テーブル）
const testDbPath = path.resolve(__dirname, '../../prisma/test44.db');
const db = createDb(`file:${testDbPath}`);

const OTHER = 'viewer-other-user';

let app: express.Application;

const validSurface = { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' };
const validTextSurface = defaultTextViewerSurface;
const validViewer: ViewerSettings = {
  manga: {
    pc: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' },
    sp: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' }
  },
  cg: {
    pc: { direction: 'ltr', layout: 'spread', imageGap: 0, pageMode: 'paged' },
    sp: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' }
  },
  image: {
    pc: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' },
    sp: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' }
  },
  text: { pc: { ...validTextSurface }, sp: { ...validTextSurface } },
  imageCommon: { interpolation: 'auto', interpolationRules: [], fitUpscale: false }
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
  app.use('/api', createSettingsViewerRouter(db));
  app.use(errorHandler);
});

afterEach(clean);

describe('GET /api/settings/viewer', () => {
  it('ファイル無し: defaultViewerSettings を返す', async () => {
    const res = await request(app).get('/api/settings/viewer');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(defaultViewerSettings);
  });

  it('未保存のユーザーには行を作らない', async () => {
    await request(app).get('/api/settings/viewer');
    expect(await db.userSetting.count({ where: { userId: TEST_USER_ID } })).toBe(0);
  });

  it('書き込み済みの値を返す', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'viewer', validViewer);
    const res = await request(app).get('/api/settings/viewer');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(validViewer);
  });
});

describe('PUT /api/settings/viewer', () => {
  it('成功: 200 + 保存した viewer を返し 永続化される', async () => {
    const res = await request(app).put('/api/settings/viewer').send(validViewer);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(validViewer);

    const getRes = await request(app).get('/api/settings/viewer');
    expect(getRes.body).toEqual(validViewer);
  });

  // 方式Aの核心。他ユーザーのビューア設定を書き換えない
  it('他ユーザーのビューア設定に影響しない', async () => {
    const theirs = structuredClone(defaultViewerSettings);
    theirs.manga.pc.imageGap = 33;
    await writeUserSetting(db, OTHER, 'viewer', theirs);

    await request(app).put('/api/settings/viewer').send(validViewer);

    const row = await db.userSetting.findUnique({
      where: { userId_key: { userId: OTHER, key: 'viewer' } }
    });
    expect(JSON.parse(row!.value).manga.pc.imageGap).toBe(33);
  });

  it('連続 PUT: 2 回目の値で上書きされる', async () => {
    await request(app).put('/api/settings/viewer').send(validViewer);
    const second: ViewerSettings = {
      manga: {
        pc: { direction: 'rtl', layout: 'spread', imageGap: 0, pageMode: 'paged' },
        sp: { direction: 'rtl', layout: 'single', imageGap: 0, pageMode: 'paged' }
      },
      cg: {
        pc: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' },
        sp: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' }
      },
      image: {
        pc: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' },
        sp: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' }
      },
      text: {
        pc: { ...validTextSurface, fontSize: 20 },
        sp: { ...validTextSurface, writingMode: 'vertical' }
      },
      imageCommon: { interpolation: 'pixelated', interpolationRules: [], fitUpscale: true }
    };
    const res = await request(app).put('/api/settings/viewer').send(second);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(second);

    const getRes = await request(app).get('/api/settings/viewer');
    expect(getRes.body).toEqual(second);
  });

  it('direction: ttb が通る', async () => {
    const ttbViewer: ViewerSettings = {
      ...validViewer,
      image: {
        pc: { direction: 'ttb', layout: 'single', imageGap: 0, pageMode: 'scroll' },
        sp: { direction: 'ttb', layout: 'single', imageGap: 0, pageMode: 'paged' }
      }
    };
    const res = await request(app).put('/api/settings/viewer').send(ttbViewer);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(ttbViewer);
  });

  it('directionSource（綴じ方向の優先）は surface 単位で往復する', async () => {
    const withSource: ViewerSettings = {
      ...validViewer,
      manga: {
        pc: {
          direction: 'rtl',
          layout: 'spread',
          imageGap: 0,
          pageMode: 'paged',
          directionSource: 'content'
        },
        sp: { direction: 'rtl', layout: 'single', imageGap: 0, pageMode: 'paged' }
      }
    };
    const res = await request(app).put('/api/settings/viewer').send(withSource);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(withSource);

    const got = await request(app).get('/api/settings/viewer');
    expect(got.body.manga.pc.directionSource).toBe('content');
    // 省略した surface は補完されず、読む側の既定（user）に任せる
    expect(got.body.manga.sp.directionSource).toBeUndefined();
  });

  it('text 無し PUT（v5 世代クライアント）でも 200 で text がデフォルト補完される', async () => {
    const { text: _text, ...noText } = validViewer;
    const res = await request(app).put('/api/settings/viewer').send(noText);
    expect(res.status).toBe(200);
    expect(res.body.text.pc).toEqual(validTextSurface);
    expect(res.body.text.sp).toEqual(validTextSurface);
  });

  it('imageCommon 無し PUT（補間を知らない世代のクライアント）でも 200 でデフォルト補完される', async () => {
    const { imageCommon: _imageCommon, ...noImageCommon } = validViewer;
    const res = await request(app).put('/api/settings/viewer').send(noImageCommon);
    expect(res.status).toBe(200);
    expect(res.body.imageCommon).toEqual({
      interpolation: 'auto',
      interpolationRules: [],
      fitUpscale: false
    });
  });

  it('タグルールは並び順（= 優先順位）を保って往復する', async () => {
    const rules = [
      { tagId: 3, tagTitle: 'ピクセルアート', interpolation: 'pixelated' },
      { tagId: 1, tagTitle: '高解像度イラスト', interpolation: 'auto' }
    ];
    const res = await request(app)
      .put('/api/settings/viewer')
      .send({ ...validViewer, imageCommon: { interpolation: 'auto', interpolationRules: rules } });
    expect(res.status).toBe(200);
    expect(res.body.imageCommon.interpolationRules).toEqual(rules);

    const getRes = await request(app).get('/api/settings/viewer');
    expect(getRes.body.imageCommon.interpolationRules).toEqual(rules);
  });

  it('タグルールが上限（50件）を超えると 400', async () => {
    const rules = Array.from({ length: 51 }, (_, i) => ({
      tagId: i + 1,
      tagTitle: `タグ${i + 1}`,
      interpolation: 'pixelated'
    }));
    const res = await request(app)
      .put('/api/settings/viewer')
      .send({ ...validViewer, imageCommon: { interpolation: 'auto', interpolationRules: rules } });
    expect(res.status).toBe(400);
  });

  it('必須キー欠損 (image 抜け) → 400 + issues', async () => {
    const { image: _image, ...noImage } = validViewer;
    const res = await request(app).put('/api/settings/viewer').send(noImage);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid viewer settings');
    expect(Array.isArray(res.body.issues)).toBe(true);
    expect(res.body.issues.length).toBeGreaterThan(0);
  });

  it('surface キー欠損 (manga.sp 抜け) → 400', async () => {
    const { sp: _sp, ...noSp } = validViewer.manga;
    const res = await request(app)
      .put('/api/settings/viewer')
      .send({ ...validViewer, manga: noSp });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid viewer settings');
  });

  it('余分キー (viewer 直下に theme) → 400', async () => {
    const res = await request(app)
      .put('/api/settings/viewer')
      .send({ ...validViewer, theme: 'dark' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid viewer settings');
    expect(Array.isArray(res.body.issues)).toBe(true);
  });

  it('surface の余分キー → 400', async () => {
    const res = await request(app)
      .put('/api/settings/viewer')
      .send({ ...validViewer, manga: { ...validViewer.manga, pc: { ...validSurface, extra: 1 } } });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid viewer settings');
  });

  it('旧 scrollMode キーを含む surface → 400（strict）', async () => {
    const res = await request(app)
      .put('/api/settings/viewer')
      .send({
        ...validViewer,
        manga: { ...validViewer.manga, pc: { ...validSurface, scrollMode: 'paged' } }
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid viewer settings');
  });

  it('enum 違反 (direction: "top") → 400', async () => {
    const res = await request(app)
      .put('/api/settings/viewer')
      .send({
        ...validViewer,
        manga: { ...validViewer.manga, pc: { ...validSurface, direction: 'top' } }
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid viewer settings');
  });

  it('空 body {} → 400', async () => {
    const res = await request(app).put('/api/settings/viewer').send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid viewer settings');
  });

  it('PUT 失敗時に保存済みの値は変わらない', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'viewer', validViewer);
    await request(app).put('/api/settings/viewer').send({ invalid: true });

    const getRes = await request(app).get('/api/settings/viewer');
    expect(getRes.body).toEqual(validViewer);
  });
});
