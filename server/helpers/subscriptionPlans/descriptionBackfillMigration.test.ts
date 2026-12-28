// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createDb } from '../prismaClient';

// プラン・受け皿・クリエイターを全消去するため専用 numbered DB を使う
const db = createDb(`file:${path.resolve(__dirname, '../../../prisma/test214.db')}`);

const MIGRATION_DIR = path.resolve(__dirname, '../../../prisma/migrations');

/** `_backfill_subscription_plan_description` のマイグレーションを SQL 文に割る（コメント行は除く） */
function migrationStatements(): string[] {
  const dir = fs
    .readdirSync(MIGRATION_DIR)
    .find((d) => d.endsWith('_backfill_subscription_plan_description'));
  if (!dir)
    throw new Error('backfill_subscription_plan_description のマイグレーションがありません');
  const sql = fs.readFileSync(path.join(MIGRATION_DIR, dir, 'migration.sql'), 'utf8');
  return sql
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

async function runMigration() {
  for (const statement of migrationStatements()) await db.$executeRawUnsafe(statement);
}

async function clean() {
  await db.collectedPlan.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.platform.deleteMany();
  await db.creator.deleteMany();
}

let platformId = 0;
let creatorId = 0;
beforeEach(async () => {
  await clean();
  platformId = (await db.platform.create({ data: { name: 'backfill-site' } })).id;
  creatorId = (await db.creator.create({ data: { name: 'backfill-作者' } })).id;
});
afterAll(async () => {
  await clean();
  await db.$disconnect();
});

async function plan(name: string, description: string | null = null) {
  return db.subscriptionPlan.create({
    data: { name, tier: 1, authorId: creatorId, description }
  });
}

function row(ext: string, description: string | null, planId: number | null) {
  return db.collectedPlan.create({
    data: {
      platformId,
      creatorExternalId: 'c1',
      creatorName: '作者',
      planExternalId: ext,
      name: ext,
      fee: 500,
      currency: 'JPY',
      position: 0,
      lastSeenAt: new Date(),
      description,
      planId
    }
  });
}

const descriptionOf = async (id: number) =>
  (await db.subscriptionPlan.findUniqueOrThrow({ where: { id } })).description;

describe('結んだプランへ受け皿の説明文を埋め戻す移行', () => {
  it('結んだ行の説明文がプランに写る', async () => {
    const p = await plan('A');
    await row('a', '説明です', p.id);
    await runMigration();
    expect(await descriptionOf(p.id)).toBe('説明です');
  });

  it('結ばれていないプランは触らない', async () => {
    const p = await plan('手', '手書き');
    await row('x', '別の説明', null);
    await runMigration();
    expect(await descriptionOf(p.id)).toBe('手書き');
  });

  it('受け皿の説明文が null の行に結んだプランは触らない', async () => {
    const p = await plan('A', '手書き');
    await row('a', null, p.id);
    await runMigration();
    expect(await descriptionOf(p.id)).toBe('手書き');
  });

  it('空白だけの説明は null になり、前後の空白は取れる', async () => {
    const empty = await plan('E', '旧');
    const padded = await plan('P');
    await row('e', '   ', empty.id);
    await row('p', '  前後  ', padded.id);
    await runMigration();
    expect(await descriptionOf(empty.id)).toBeNull();
    expect(await descriptionOf(padded.id)).toBe('前後');
  });

  it('2 回流しても同じ', async () => {
    const p = await plan('A');
    await row('a', '説明です', p.id);
    await runMigration();
    await runMigration();
    expect(await descriptionOf(p.id)).toBe('説明です');
  });
});
