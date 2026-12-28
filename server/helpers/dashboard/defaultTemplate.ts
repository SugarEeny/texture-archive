import type { PrismaClient } from '../prismaClient';
import { logger } from '../logger';
import { dashboardBodySchema, type DashboardBody } from './schema';
import { serializeDashboardBody } from './body';

/**
 * 新規ユーザーに用意する既定ダッシュボードのテンプレート。
 *
 * **既定の中身を変えたいときは、このファイルだけを編集すればよい。**
 * 生成物は必ず `dashboardBodySchema.parse()` を通すので、テンプレートがスキーマ違反になったら
 * 起動時ではなく `defaultTemplate.test.ts` の1件目が即座に落ちる。
 *
 * 用意するタイミングはユーザー作成時の seed ではなく **GET 時 ensure**
 * （contentListAccess.ensureFavoritesList と同じ理由 — このプロジェクトは `prisma migrate dev` を
 * 使わないため、既存ユーザー向けの移行スクリプトを書かずに済ませたい）。
 */

export const DEFAULT_DASHBOARD_NAME = 'マイダッシュボード';

/**
 * グループの高さ（外側グリッドの行数）。2グループを縦に積むので y は 0 と GROUP_H になる。
 * 行高の既定が 40px なので 10 行 ≒ 460px。サムネイルのタイルが 2 段見える程度を狙っている。
 */
const GROUP_H = 10;

/** グループ内グリッドの分解能。ウィジェットが箱をちょうど埋めるよう widgets の w/h と揃える */
const INNER_COLS = 12;
const INNER_ROWS = 6;

/**
 * 「タイトル付きグループ + 作品一覧ウィジェット1つ」の型。
 * ID はテンプレート固定でよい（毎回同じ body になる）。body 内で重複しないことだけ守る。
 */
function contentListGroup(key: string, title: string, query: string, y: number) {
  return {
    id: `default-${key}`,
    title,
    layout: { x: 0, y, w: 24, h: GROUP_H },
    innerCols: INNER_COLS,
    innerRows: INNER_ROWS,
    widgets: [
      {
        id: `default-${key}-list`,
        type: 'content-list',
        // 内側グリッドを埋めきる（はみ出しも余りも出ない）
        layout: { x: 0, y: 0, w: INNER_COLS, h: INNER_ROWS },
        query,
        limit: 12,
        display: 'tile'
      }
    ]
  };
}

/** 既定ダッシュボードの body。cols=24 のキャンバス前提 */
export function buildDefaultDashboardBody(): DashboardBody {
  return dashboardBodySchema.parse({
    groups: [
      contentListGroup('recent', '最近アクセスした作品', 'sort=accessedAt:desc', 0),
      contentListGroup('rating', '高評価の作品', 'sort=rating:desc', GROUP_H)
    ]
  });
}

interface CreatedRow {
  id: string;
  createdAt: Date;
}

/** (createdAt, id) の全順序。同ミリ秒で衝突しても「最古」が1件に定まるようにする */
function isOlder(a: CreatedRow, b: CreatedRow): boolean {
  const diff = a.createdAt.getTime() - b.createdAt.getTime();
  return diff !== 0 ? diff < 0 : a.id < b.id;
}

/**
 * 並列 GET で複数の ensure が同時に「0件」を見ると2件以上できてしまう。
 * 取り消すのは**自分が今作った行だけ**に限定する（同時に POST された利用者の盤を巻き込まないため）。
 */
async function dropIfLost(db: PrismaClient, userId: string, created: CreatedRow): Promise<void> {
  const rows = await db.dashboard.findMany({
    where: { userId },
    select: { id: true, createdAt: true }
  });
  if (rows.length <= 1) return;

  const oldest = rows.reduce((a, b) => (isOlder(a, b) ? a : b));
  if (oldest.id === created.id) return;

  await db.dashboard.delete({ where: { id: created.id } });
  logger.info('dashboard', 'Removed a duplicate default dashboard created concurrently', {
    userId
  });
}

/** そのユーザーのダッシュボードが0件のときだけ、テンプレートから1件作る */
export async function ensureDefaultDashboard(db: PrismaClient, userId: string): Promise<void> {
  if ((await db.dashboard.count({ where: { userId } })) > 0) return;

  const created = await db.dashboard.create({
    data: {
      userId,
      name: DEFAULT_DASHBOARD_NAME,
      body: serializeDashboardBody(buildDefaultDashboardBody())
    },
    select: { id: true, createdAt: true }
  });
  await dropIfLost(db, userId, created);
}
