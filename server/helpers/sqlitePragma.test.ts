import { describe, it, expect } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { createDb } from './prismaClient';
import type { PrismaClient } from './prismaClient';
import { applySqlitePragmas } from './sqlitePragma';

/**
 * pragma は DB ファイルの状態そのものを変えるため、共有 test.db ではなく
 * 毎回まっさらな一時 DB を作って検証する（journal_mode の初期値が delete である必要がある）。
 */
async function createScratchDb(): Promise<{ db: PrismaClient; dir: string }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-pragma-'));
  const db = createDb(`file:${path.join(dir, 'scratch.db')}`);
  // journal_mode は DB ヘッダに書かれるため、0 バイトのままだと永続化されない
  await db.$executeRawUnsafe('CREATE TABLE probe (id INTEGER PRIMARY KEY)');
  return { db, dir };
}

async function readPragma(db: PrismaClient, name: string): Promise<unknown> {
  const rows = await db.$queryRawUnsafe<Record<string, unknown>[]>(`PRAGMA ${name}`);
  return rows[0]?.[name];
}

/** 整数 pragma は driver adapter の型推論で number / bigint どちらにもなり得るため揃える */
async function readIntPragma(db: PrismaClient, name: string): Promise<number> {
  return Number(await readPragma(db, name));
}

describe('applySqlitePragmas', () => {
  it('journal_mode を WAL に切り替える', async () => {
    const { db, dir } = await createScratchDb();
    try {
      expect(await readPragma(db, 'journal_mode')).toBe('delete');

      await applySqlitePragmas(db);

      expect(await readPragma(db, 'journal_mode')).toBe('wal');
    } finally {
      await db.$disconnect();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('synchronous を NORMAL(1) にする', async () => {
    const { db, dir } = await createScratchDb();
    try {
      expect(await readIntPragma(db, 'synchronous')).toBe(2);

      await applySqlitePragmas(db);

      expect(await readIntPragma(db, 'synchronous')).toBe(1);
    } finally {
      await db.$disconnect();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('二度呼んでも同じ結果になる（冪等）', async () => {
    const { db, dir } = await createScratchDb();
    try {
      await applySqlitePragmas(db);
      await applySqlitePragmas(db);

      expect(await readPragma(db, 'journal_mode')).toBe('wal');
      expect(await readIntPragma(db, 'synchronous')).toBe(1);
    } finally {
      await db.$disconnect();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
