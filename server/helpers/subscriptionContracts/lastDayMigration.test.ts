// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createDb } from '../prismaClient';
import { dayToUtcDate, utcDateToDay } from '../../routes/subscriptionContractsDto';

// 契約を全消去するため専用 numbered DB を使う
const db = createDb(`file:${path.resolve(__dirname, '../../../prisma/test201.db')}`);

const MIGRATION_DIR = path.resolve(__dirname, '../../../prisma/migrations');

/** `_contract_end_to_last_day` のマイグレーションを SQL 文に割る（コメント行は除く） */
function migrationStatements(): string[] {
  const dir = fs.readdirSync(MIGRATION_DIR).find((d) => d.endsWith('_contract_end_to_last_day'));
  if (!dir) throw new Error('contract_end_to_last_day のマイグレーションがありません');
  const sql = fs.readFileSync(path.join(MIGRATION_DIR, dir, 'migration.sql'), 'utf8');
  const withoutComments = sql
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');
  return withoutComments
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

async function runMigration() {
  for (const statement of migrationStatements()) await db.$executeRawUnsafe(statement);
}

const clean = async () => {
  await db.subscriptionContract.deleteMany();
  await db.platform.deleteMany({ where: { name: 'lastday-test' } });
};

let platformId = 0;
beforeEach(async () => {
  await clean();
  platformId = (await db.platform.create({ data: { name: 'lastday-test' } })).id;
});
afterEach(clean);

async function createContract(endedAt: string | null, dismissedEndDay: string | null = null) {
  return db.subscriptionContract.create({
    data: {
      platformId,
      amount: 500,
      cycle: 'monthly',
      startedAt: dayToUtcDate('2024-01-10'),
      endedAt: endedAt === null ? null : dayToUtcDate(endedAt),
      dismissedEndDay
    }
  });
}

/** 保存されている生の値（型と文字列）。アダプタが Date へ戻す前の形で比べる */
async function rawEndedAt(id: number): Promise<unknown> {
  const rows = await db.$queryRawUnsafe<{ ended_at: unknown }[]>(
    'SELECT typeof("ended_at") || \':\' || CAST("ended_at" AS TEXT) AS ended_at FROM "subscription_contracts" WHERE "id" = ?',
    id
  );
  return rows[0].ended_at;
}

describe('契約の終了日を最後の日へずらす移行', () => {
  it('契約が無い DB でも例外なく流れる', async () => {
    await expect(runMigration()).resolves.toBeUndefined();
  });

  it('endedAt が 1 日前になり、Prisma で読み直せる', async () => {
    const c = await createContract('2026-10-01');
    await runMigration();
    const row = await db.subscriptionContract.findUniqueOrThrow({ where: { id: c.id } });
    expect(utcDateToDay(row.endedAt as Date)).toBe('2026-09-30');
  });

  it('生の文字列は Prisma が同じ日を書いたときの文字列と一致する', async () => {
    const migrated = await createContract('2026-10-01');
    const direct = await createContract('2026-09-30');
    const directRaw = await rawEndedAt(direct.id);
    await runMigration();
    expect(await rawEndedAt(migrated.id)).toBe(directRaw);
  });

  it('null は null のまま、startedAt は動かない', async () => {
    const c = await createContract(null);
    await runMigration();
    const row = await db.subscriptionContract.findUniqueOrThrow({ where: { id: c.id } });
    expect(row.endedAt).toBeNull();
    expect(utcDateToDay(row.startedAt)).toBe('2024-01-10');
  });

  it('dismissedEndDay も 1 日前になる（null は null のまま）', async () => {
    const a = await createContract('2026-10-01', '2026-10-01');
    const b = await createContract(null, null);
    await runMigration();
    const rows = await db.subscriptionContract.findMany({ where: { id: { in: [a.id, b.id] } } });
    const byId = new Map(rows.map((r) => [r.id, r.dismissedEndDay]));
    expect(byId.get(a.id)).toBe('2026-09-30');
    expect(byId.get(b.id)).toBeNull();
  });

  it.each([
    ['月またぎ', '2026-03-01', '2026-02-28'],
    ['年またぎ', '2026-01-01', '2025-12-31'],
    ['うるう年', '2024-03-01', '2024-02-29']
  ])('%s: %s → %s', async (_name, before, after) => {
    const c = await createContract(before, before);
    await runMigration();
    const row = await db.subscriptionContract.findUniqueOrThrow({ where: { id: c.id } });
    expect(utcDateToDay(row.endedAt as Date)).toBe(after);
    expect(row.dismissedEndDay).toBe(after);
  });
});
