// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb } from '../test/createTestApp';
import { ensureTestUser } from '../test/stubAuth';
import {
  requireReadableDashboard,
  requireWritableDashboard,
  parseDashboardIdParam
} from './dashboardAccess';
import { EMPTY_DASHBOARD_BODY, serializeDashboardBody } from './dashboard/body';

/**
 * ダッシュボードの認可。dashboards テーブルしか触らない（content を deleteMany しない）ので
 * 共有 test.db を使う。行はテスト専用ユーザーに紐づけて後片付けする。
 */
// dashboard / user を deleteMany するため専用 numbered DB を使う（共有 test.db だと並列衝突する）
const db = createTestDb('test86.db');

const OWNER_ID = 'dashboard-access-owner';
const OTHER_ID = 'dashboard-access-other';
const ADMIN_ID = 'dashboard-access-admin';

async function cleanup() {
  await db.dashboard.deleteMany({ where: { userId: { in: [OWNER_ID, OTHER_ID, ADMIN_ID] } } });
}

beforeEach(async () => {
  await cleanup();
  await ensureTestUser(db, OWNER_ID, 'user');
  await ensureTestUser(db, OTHER_ID, 'user');
  await ensureTestUser(db, ADMIN_ID, 'admin');
});
afterEach(cleanup);

async function createDashboard(userId: string, isPublic: boolean, name = 'テスト盤') {
  return db.dashboard.create({
    data: { userId, name, isPublic, body: serializeDashboardBody(EMPTY_DASHBOARD_BODY) },
    select: { id: true }
  });
}

/** 投げられた HttpError のステータスを取り出す（テストの意図はステータスだけ） */
async function statusOf(run: () => Promise<unknown>): Promise<number> {
  try {
    await run();
  } catch (e) {
    return (e as { status: number }).status;
  }
  throw new Error('エラーが投げられませんでした');
}

describe('requireReadableDashboard', () => {
  it('自分のダッシュボードは非公開でも読める', async () => {
    const { id } = await createDashboard(OWNER_ID, false);
    const row = await requireReadableDashboard(db, id, OWNER_ID);
    expect(row).toMatchObject({ id, userId: OWNER_ID, isPublic: false });
  });

  it('他人の公開ダッシュボードは読める（作成者名も引ける）', async () => {
    const { id } = await createDashboard(OWNER_ID, true);
    const row = await requireReadableDashboard(db, id, OTHER_ID);
    expect(row.id).toBe(id);
    expect(row.user.username).toBe(`fixture-${OWNER_ID}`);
  });

  it('他人の非公開ダッシュボードは 404', async () => {
    const { id } = await createDashboard(OWNER_ID, false);
    expect(await statusOf(() => requireReadableDashboard(db, id, OTHER_ID))).toBe(404);
  });

  it('存在しない ID は 404', async () => {
    expect(await statusOf(() => requireReadableDashboard(db, 'no-such-id', OWNER_ID))).toBe(404);
  });

  it('body も一緒に返す（詳細取得を1クエリで済ませるため）', async () => {
    const { id } = await createDashboard(OWNER_ID, false);
    const row = await requireReadableDashboard(db, id, OWNER_ID);
    expect(typeof row.body).toBe('string');
  });
});

describe('parseDashboardIdParam', () => {
  it('文字列 ID はそのまま返す', () => {
    expect(parseDashboardIdParam('clx123')).toBe('clx123');
  });

  it('文字列以外・空文字は 400', () => {
    // Express の req.params は型上 string[] を含む（?id=a&id=b 由来）ので弾く
    for (const raw of [undefined, 42, ['a', 'b'], '']) {
      expect(() => parseDashboardIdParam(raw)).toThrow(
        expect.objectContaining({ status: 400 }) as Error
      );
    }
  });
});

describe('requireWritableDashboard', () => {
  it('所有者は書ける', async () => {
    const { id } = await createDashboard(OWNER_ID, false);
    const row = await requireWritableDashboard(db, id, OWNER_ID);
    expect(row.id).toBe(id);
  });

  it('他人の公開ダッシュボードは 403（存在は公開済みなので伏せない）', async () => {
    const { id } = await createDashboard(OWNER_ID, true);
    expect(await statusOf(() => requireWritableDashboard(db, id, OTHER_ID))).toBe(403);
  });

  it('他人の非公開ダッシュボードは存在を伏せて 404', async () => {
    const { id } = await createDashboard(OWNER_ID, false);
    expect(await statusOf(() => requireWritableDashboard(db, id, OTHER_ID))).toBe(404);
  });

  // ContentList と違い admin を通さない。ダッシュボードは個人の飾り棚なので、
  // 管理者が他人の飾り付けを変える正当な理由が無い（dashboardAccess.ts の JSDoc 参照）
  it('admin であっても他人の公開ダッシュボードは 403', async () => {
    const { id } = await createDashboard(OWNER_ID, true);
    expect(await statusOf(() => requireWritableDashboard(db, id, ADMIN_ID))).toBe(403);
  });

  it('admin であっても他人の非公開ダッシュボードは 404', async () => {
    const { id } = await createDashboard(OWNER_ID, false);
    expect(await statusOf(() => requireWritableDashboard(db, id, ADMIN_ID))).toBe(404);
  });

  it('存在しない ID は 404', async () => {
    expect(await statusOf(() => requireWritableDashboard(db, 'no-such-id', OWNER_ID))).toBe(404);
  });
});
