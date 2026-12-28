// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../test/createTestApp';
import { stubAuth, ensureTestUser } from '../test/stubAuth';
import { createDashboardsRouter } from './dashboards';
import { DEFAULT_DASHBOARD_NAME } from '../helpers/dashboard/defaultTemplate';

/**
 * ダッシュボード API。dashboards テーブルしか触らない（content を deleteMany しない）ので
 * 共有 test.db を使い、行はテスト専用ユーザーに紐づけて後片付けする。
 */
// dashboard / user を deleteMany するため専用 numbered DB を使う（共有 test.db だと並列衝突する）
const db = createTestDb('test85.db');

const OWNER_ID = 'dashboards-route-owner';
const OTHER_ID = 'dashboards-route-other';
const ADMIN_ID = 'dashboards-route-admin';
const USER_IDS = [OWNER_ID, OTHER_ID, ADMIN_ID];

interface SummaryDto {
  id: string;
  name: string;
  icon: string;
  isPublic: boolean;
  sortOrder: number;
  isOwner: boolean;
  ownerName: string;
}

let app!: express.Express;
let otherApp!: express.Express;
let adminApp!: express.Express;

function buildApp(userId: string, role = 'user'): express.Express {
  const a = express();
  a.use(express.json());
  a.use(stubAuth({ id: userId, role }));
  a.use('/api', createDashboardsRouter(db));
  return a;
}

beforeAll(() => {
  app = buildApp(OWNER_ID);
  otherApp = buildApp(OTHER_ID);
  adminApp = buildApp(ADMIN_ID, 'admin');
});

async function cleanup() {
  await db.dashboard.deleteMany({ where: { userId: { in: USER_IDS } } });
}

beforeEach(async () => {
  await cleanup();
  await ensureTestUser(db, OWNER_ID, 'user');
  await ensureTestUser(db, OTHER_ID, 'user');
  await ensureTestUser(db, ADMIN_ID, 'admin');
});
afterEach(cleanup);

/** 中身のあるテンプレート。既定値で埋まる項目も明示して往復で欠けないことを見る */
const SAMPLE_BODY = {
  groups: [
    {
      id: 'g1',
      title: 'テストグループ',
      layout: { x: 0, y: 0, w: 12, h: 4 },
      innerCols: 12,
      widgets: [
        {
          id: 'w1',
          type: 'content-list',
          layout: { x: 0, y: 0, w: 6, h: 4 },
          query: 'ct=manga&sort=rating:desc',
          limit: 5,
          display: 'card',
          showTitle: true,
          showBadge: false
        }
      ]
    }
  ]
};

/** 所有者として1件作り、その id を返す */
async function createDashboard(name = 'テスト盤', overrides: Record<string, unknown> = {}) {
  const res = await request(app)
    .post('/api/dashboards')
    .send({ name, ...overrides });
  return res.body.id as string;
}

describe('GET /api/dashboards', () => {
  it('初回アクセスで既定ダッシュボードが自動生成される', async () => {
    const res = await request(app).get('/api/dashboards');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      name: DEFAULT_DASHBOARD_NAME,
      isOwner: true,
      isPublic: false,
      ownerName: `fixture-${OWNER_ID}`
    });
  });

  it('2回呼んでも既定ダッシュボードは1件のまま（ensure が冪等）', async () => {
    const first = await request(app).get('/api/dashboards');
    const second = await request(app).get('/api/dashboards');

    expect(second.body).toHaveLength(1);
    expect(second.body[0].id).toBe(first.body[0].id);
  });

  // 一覧は「自分の全件 + 他人の公開全件」を返すので body まで載せると膨らむ
  it('一覧には body を含めない', async () => {
    const res = await request(app).get('/api/dashboards');
    expect(res.body[0].body).toBeUndefined();
  });

  it('sortOrder 昇順で並ぶ', async () => {
    await request(app).get('/api/dashboards');
    await createDashboard('2番目');
    await createDashboard('3番目');

    const res = await request(app).get('/api/dashboards');
    expect(res.body.map((d: SummaryDto) => d.name)).toEqual([
      DEFAULT_DASHBOARD_NAME,
      '2番目',
      '3番目'
    ]);
  });

  it('他人の公開ダッシュボードは一覧に出る（isOwner=false / ownerName つき）', async () => {
    const id = await createDashboard('公開盤', { isPublic: true });

    const res = await request(otherApp).get('/api/dashboards');

    const shared = res.body.find((d: SummaryDto) => d.id === id);
    expect(shared).toMatchObject({
      name: '公開盤',
      isOwner: false,
      ownerName: `fixture-${OWNER_ID}`
    });
  });

  it('他人の非公開ダッシュボードは一覧に出ない', async () => {
    const id = await createDashboard('非公開盤');

    const res = await request(otherApp).get('/api/dashboards');
    expect(res.body.map((d: SummaryDto) => d.id)).not.toContain(id);
  });
});

describe('GET /api/dashboards/:id', () => {
  it('自分のダッシュボードは body 付きで取れる', async () => {
    const id = await createDashboard('中身あり', { body: SAMPLE_BODY });

    const res = await request(app).get(`/api/dashboards/${id}`);

    expect(res.status).toBe(200);
    expect(res.body.body.groups[0].title).toBe('テストグループ');
    expect(res.body.body.groups[0].widgets[0]).toMatchObject({
      type: 'content-list',
      query: 'ct=manga&sort=rating:desc',
      limit: 5,
      display: 'card',
      showBadge: false
    });
  });

  it('他人の公開ダッシュボードは読める', async () => {
    const id = await createDashboard('公開盤', { isPublic: true });

    const res = await request(otherApp).get(`/api/dashboards/${id}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ isOwner: false, ownerName: `fixture-${OWNER_ID}` });
  });

  it('他人の非公開ダッシュボードは存在を伏せて 404', async () => {
    const id = await createDashboard('非公開盤');
    const res = await request(otherApp).get(`/api/dashboards/${id}`);
    expect(res.status).toBe(404);
  });

  it('存在しない ID は 404', async () => {
    const res = await request(app).get('/api/dashboards/no-such-id');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/dashboards', () => {
  it('メタと body を指定して作成できる', async () => {
    const res = await request(app).post('/api/dashboards').send({
      name: '新しい盤',
      icon: 'star',
      cols: 12,
      fitMode: 'fit',
      rows: 8,
      body: SAMPLE_BODY
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: '新しい盤',
      icon: 'star',
      cols: 12,
      fitMode: 'fit',
      rows: 8,
      isOwner: true
    });
    expect(res.body.body.groups).toHaveLength(1);
  });

  it('body 省略時は空のキャンバスになる', async () => {
    const res = await request(app).post('/api/dashboards').send({ name: '空の盤' });
    expect(res.status).toBe(201);
    expect(res.body.body).toEqual({ groups: [] });
  });

  it('sortOrder は自分の最大値 + 1 になる', async () => {
    const first = await request(app).post('/api/dashboards').send({ name: '1枚目' });
    const second = await request(app).post('/api/dashboards').send({ name: '2枚目' });

    expect(second.body.sortOrder).toBe(first.body.sortOrder + 1);
  });

  it('name が空なら 400', async () => {
    const res = await request(app).post('/api/dashboards').send({ name: '' });
    expect(res.status).toBe(400);
  });

  it('未知のキーを含むと 400（.strict()）', async () => {
    const res = await request(app).post('/api/dashboards').send({ name: 'x', unknown: 1 });
    expect(res.status).toBe(400);
  });
});

describe('PUT /api/dashboards/:id', () => {
  it('POST → PUT → GET で body が保たれる', async () => {
    const id = await createDashboard('往復');

    const put = await request(app)
      .put(`/api/dashboards/${id}`)
      .send({ name: '往復（更新後）', body: SAMPLE_BODY });
    expect(put.status).toBe(200);

    const get = await request(app).get(`/api/dashboards/${id}`);
    expect(get.body.name).toBe('往復（更新後）');
    expect(get.body.body).toEqual(put.body.body);
    expect(get.body.body.groups[0].widgets[0].query).toBe('ct=manga&sort=rating:desc');
  });

  // 編集ドロワーからの保存経路。payload に allowOverlap が無いと zod の .default(false) が
  // 黙って埋めるため、送りさえすれば保存されることを往復で固定する
  it('重なり許可を true にすると保存され、再取得しても true のまま', async () => {
    const id = await createDashboard('重なり保存');

    const before = await request(app).get(`/api/dashboards/${id}`);
    expect(before.body.allowOverlap).toBe(false);

    const put = await request(app)
      .put(`/api/dashboards/${id}`)
      .send({ name: '重なり保存', allowOverlap: true, body: SAMPLE_BODY });
    expect(put.status).toBe(200);
    expect(put.body.allowOverlap).toBe(true);

    const get = await request(app).get(`/api/dashboards/${id}`);
    expect(get.body.allowOverlap).toBe(true);
  });

  it('body の未知キーは 400（.strict() 違反）', async () => {
    const id = await createDashboard('厳格');

    const res = await request(app)
      .put(`/api/dashboards/${id}`)
      .send({ name: '厳格', body: { groups: [], extra: true } });

    expect(res.status).toBe(400);
  });

  it('他人の公開ダッシュボードへの PUT は 403', async () => {
    const id = await createDashboard('公開盤', { isPublic: true });
    const res = await request(otherApp).put(`/api/dashboards/${id}`).send({ name: '乗っ取り' });
    expect(res.status).toBe(403);
  });

  it('他人の非公開ダッシュボードへの PUT は存在を伏せて 404', async () => {
    const id = await createDashboard('非公開盤');
    const res = await request(otherApp).put(`/api/dashboards/${id}`).send({ name: '乗っ取り' });
    expect(res.status).toBe(404);
  });

  // マイリストと違い admin も通さない（個人の飾り棚なので）
  it('admin であっても他人の公開ダッシュボードは編集できない（403）', async () => {
    const id = await createDashboard('公開盤', { isPublic: true });
    const res = await request(adminApp).put(`/api/dashboards/${id}`).send({ name: '管理者権限' });
    expect(res.status).toBe(403);
  });

  it('admin であっても他人の非公開ダッシュボードは 404', async () => {
    const id = await createDashboard('非公開盤');
    const res = await request(adminApp).put(`/api/dashboards/${id}`).send({ name: '管理者権限' });
    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/dashboards/:id', () => {
  it('メタだけを部分更新できる（body は返さない）', async () => {
    const id = await createDashboard('改名前', { body: SAMPLE_BODY });

    const res = await request(app).patch(`/api/dashboards/${id}`).send({ name: '改名後' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, name: '改名後' });
    expect(res.body.body).toBeUndefined();
  });

  it('共有フラグを切り替えられる（body は消えない）', async () => {
    const id = await createDashboard('共有切替', { body: SAMPLE_BODY });

    const on = await request(app).patch(`/api/dashboards/${id}`).send({ isPublic: true });
    expect(on.body.isPublic).toBe(true);

    const get = await request(app).get(`/api/dashboards/${id}`);
    expect(get.body.body.groups).toHaveLength(1);
  });

  it('重なり許可を切り替えられる', async () => {
    const id = await createDashboard('重なり切替');

    const before = await request(app).get(`/api/dashboards/${id}`);
    expect(before.body.allowOverlap).toBe(false);

    const res = await request(app).patch(`/api/dashboards/${id}`).send({ allowOverlap: true });
    expect(res.body.allowOverlap).toBe(true);
  });

  it('空の更新は 400', async () => {
    const id = await createDashboard('空更新');
    const res = await request(app).patch(`/api/dashboards/${id}`).send({});
    expect(res.status).toBe(400);
  });

  it('他人の公開ダッシュボードへの PATCH は 403', async () => {
    const id = await createDashboard('公開盤', { isPublic: true });
    const res = await request(otherApp).patch(`/api/dashboards/${id}`).send({ name: '乗っ取り' });
    expect(res.status).toBe(403);
  });

  it('admin であっても他人のダッシュボードは PATCH できない（403）', async () => {
    const id = await createDashboard('公開盤', { isPublic: true });
    const res = await request(adminApp).patch(`/api/dashboards/${id}`).send({ name: '管理者権限' });
    expect(res.status).toBe(403);
  });
});

describe('DELETE /api/dashboards/:id', () => {
  it('削除できる', async () => {
    const id = await createDashboard('消す盤');

    const del = await request(app).delete(`/api/dashboards/${id}`);
    expect(del.status).toBe(200);

    const res = await request(app).get(`/api/dashboards/${id}`);
    expect(res.status).toBe(404);
  });

  // 0件になっても次の GET が ensure でテンプレートを作り直すので、最後の1件も消してよい
  it('最後の1件でも削除でき、次の GET で既定ダッシュボードが復活する', async () => {
    const list = await request(app).get('/api/dashboards');
    expect(list.body).toHaveLength(1);

    await request(app).delete(`/api/dashboards/${list.body[0].id}`);

    const res = await request(app).get('/api/dashboards');
    expect(res.body).toHaveLength(1);
    expect(res.body[0].name).toBe(DEFAULT_DASHBOARD_NAME);
    expect(res.body[0].id).not.toBe(list.body[0].id);
  });

  it('他人の公開ダッシュボードは削除できない（403）', async () => {
    const id = await createDashboard('公開盤', { isPublic: true });
    const res = await request(otherApp).delete(`/api/dashboards/${id}`);
    expect(res.status).toBe(403);
  });

  it('他人の非公開ダッシュボードは 404', async () => {
    const id = await createDashboard('非公開盤');
    const res = await request(otherApp).delete(`/api/dashboards/${id}`);
    expect(res.status).toBe(404);
  });

  it('admin であっても他人のダッシュボードは削除できない（403）', async () => {
    const id = await createDashboard('公開盤', { isPublic: true });
    const res = await request(adminApp).delete(`/api/dashboards/${id}`);
    expect(res.status).toBe(403);
  });
});

describe('PUT /api/dashboards/order', () => {
  it('配列順に sortOrder を振り直す', async () => {
    const a = await createDashboard('A');
    const b = await createDashboard('B');
    const c = await createDashboard('C');

    const res = await request(app)
      .put('/api/dashboards/order')
      .send({ ids: [c, a, b] });
    expect(res.status).toBe(200);

    const list = await request(app).get('/api/dashboards');
    expect(list.body.map((d: SummaryDto) => d.name)).toEqual(['C', 'A', 'B']);
  });

  // 他人の ID が混ざるのは複数タブ・古い画面からの送信で普通に起きる。
  // 403 で全体を失敗させず、自分の分だけ反映して受け流す
  it('他人の ID が混ざっても 403 にせず自分の分だけ反映する', async () => {
    const a = await createDashboard('A');
    const b = await createDashboard('B');
    const foreign = await request(otherApp).post('/api/dashboards').send({ name: '他人の盤' });

    const res = await request(app)
      .put('/api/dashboards/order')
      .send({ ids: [b, foreign.body.id, a] });
    expect(res.status).toBe(200);

    const list = await request(app).get('/api/dashboards');
    expect(list.body.map((d: SummaryDto) => d.name)).toEqual(['B', 'A']);

    // 他人の盤の並び順は書き換わっていない
    const foreignRow = await db.dashboard.findUnique({ where: { id: foreign.body.id } });
    expect(foreignRow?.sortOrder).toBe(foreign.body.sortOrder);
  });

  it('ids が配列でなければ 400', async () => {
    const res = await request(app).put('/api/dashboards/order').send({ ids: 'abc' });
    expect(res.status).toBe(400);
  });

  // :id より先に登録していないと order が ID として解釈されてしまう
  it('order は :id ルートに食われない', async () => {
    const res = await request(app).put('/api/dashboards/order').send({ ids: [] });
    expect(res.status).toBe(200);
  });
});
