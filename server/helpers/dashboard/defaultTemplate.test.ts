// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { ensureTestUser } from '../../test/stubAuth';
import { dashboardBodySchema } from './schema';
import { serializeDashboardBody, EMPTY_DASHBOARD_BODY } from './body';
import {
  DEFAULT_DASHBOARD_NAME,
  buildDefaultDashboardBody,
  ensureDefaultDashboard
} from './defaultTemplate';

// dashboard を deleteMany するため専用 numbered DB を使う（共有 test.db だと並列衝突する）
const db = createTestDb('test87.db');

const FRESH_ID = 'dashboard-template-fresh';
const HAVING_ID = 'dashboard-template-having';

async function cleanup() {
  await db.dashboard.deleteMany({ where: { userId: { in: [FRESH_ID, HAVING_ID] } } });
}

beforeEach(async () => {
  await cleanup();
  await ensureTestUser(db, FRESH_ID, 'user');
  await ensureTestUser(db, HAVING_ID, 'user');
});
afterEach(cleanup);

describe('buildDefaultDashboardBody', () => {
  // テンプレートを書き換えてスキーマ違反になったら、この1件で気付ける
  it('dashboardBodySchema を満たす', () => {
    expect(dashboardBodySchema.safeParse(buildDefaultDashboardBody()).success).toBe(true);
  });

  it('「最近アクセスした作品」と「高評価の作品」の2グループを縦に並べる', () => {
    const body = buildDefaultDashboardBody();

    expect(body.groups.map((g) => g.title)).toEqual(['最近アクセスした作品', '高評価の作品']);
    // 1グループ目の高さ（GROUP_H）ぶんだけ下にずれる
    const [first, second] = body.groups;
    expect(first.layout.y).toBe(0);
    expect(second.layout.y).toBe(first.layout.h);
    // cols=24 のキャンバス前提で横幅いっぱいに敷く
    expect(body.groups.every((g) => g.layout.x === 0 && g.layout.w === 24)).toBe(true);
  });

  // 内側グリッドは箱をちょうど埋める設計なので、ウィジェットが innerCols x innerRows を
  // 埋めきっていないと余りやはみ出しが出る
  it('各グループは内側グリッドを埋めきる content-list ウィジェットを1つ持つ', () => {
    const body = buildDefaultDashboardBody();

    for (const group of body.groups) {
      expect(group.widgets).toHaveLength(1);
      expect(group.widgets[0].layout).toEqual({
        x: 0,
        y: 0,
        w: group.innerCols,
        h: group.innerRows
      });
    }
  });

  it('並び替えだけが違う2つの作品一覧になっている', () => {
    const widgets = buildDefaultDashboardBody().groups.map((g) => g.widgets[0]);

    expect(widgets.map((w) => w.type)).toEqual(['content-list', 'content-list']);
    expect(widgets.map((w) => (w.type === 'content-list' ? w.query : null))).toEqual([
      'sort=accessedAt:desc',
      'sort=rating:desc'
    ]);
    for (const widget of widgets) {
      expect(widget).toMatchObject({ limit: 12, display: 'tile' });
    }
  });

  it('グループ / ウィジェットの ID が body 内で重複しない', () => {
    const body = buildDefaultDashboardBody();
    const ids = body.groups.flatMap((g) => [g.id, ...g.widgets.map((w) => w.id)]);

    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('ensureDefaultDashboard', () => {
  it('1件も無いユーザーに既定ダッシュボードを作る', async () => {
    await ensureDefaultDashboard(db, FRESH_ID);

    const rows = await db.dashboard.findMany({ where: { userId: FRESH_ID } });
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe(DEFAULT_DASHBOARD_NAME);
    expect(JSON.parse(rows[0].body)).toEqual(buildDefaultDashboardBody());
  });

  it('2回呼んでも1件のまま（冪等）', async () => {
    await ensureDefaultDashboard(db, FRESH_ID);
    const first = await db.dashboard.findFirst({ where: { userId: FRESH_ID } });

    await ensureDefaultDashboard(db, FRESH_ID);

    const rows = await db.dashboard.findMany({ where: { userId: FRESH_ID } });
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(first?.id);
  });

  it('並列に呼んでも1件しか残らない', async () => {
    await Promise.all([
      ensureDefaultDashboard(db, FRESH_ID),
      ensureDefaultDashboard(db, FRESH_ID),
      ensureDefaultDashboard(db, FRESH_ID)
    ]);

    expect(await db.dashboard.count({ where: { userId: FRESH_ID } })).toBe(1);
  });

  it('既にダッシュボードを持つユーザーには作らない', async () => {
    const own = await db.dashboard.create({
      data: {
        userId: HAVING_ID,
        name: '自作の盤',
        body: serializeDashboardBody(EMPTY_DASHBOARD_BODY)
      }
    });

    await ensureDefaultDashboard(db, HAVING_ID);

    const rows = await db.dashboard.findMany({ where: { userId: HAVING_ID } });
    expect(rows.map((r) => r.id)).toEqual([own.id]);
  });
});
