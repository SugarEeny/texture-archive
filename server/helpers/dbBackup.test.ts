import { describe, it, expect } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { createDb } from './prismaClient';
import type { PrismaClient } from './prismaClient';
import { buildBackupFileName, backupDatabase } from './dbBackup';

/**
 * バックアップは DB ファイルを丸ごと複製するため、共有 test.db ではなく
 * 一時ディレクトリに使い捨ての DB を作って検証する。
 */
async function createScratchDb(): Promise<{ db: PrismaClient; dir: string }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-backup-'));
  const db = createDb(`file:${path.join(dir, 'source.db')}`);
  await db.$executeRawUnsafe('CREATE TABLE note (id INTEGER PRIMARY KEY, body TEXT)');
  await db.$executeRawUnsafe("INSERT INTO note (id, body) VALUES (1, 'ひとつめ'), (2, 'ふたつめ')");
  return { db, dir };
}

/** バックアップ先を新しい接続で開き直し、中身が読めることを確かめる */
async function readNoteBodies(file: string): Promise<string[]> {
  const db = createDb(`file:${file}`);
  try {
    const rows = await db.$queryRawUnsafe<{ body: string }[]>('SELECT body FROM note ORDER BY id');
    return rows.map((r) => r.body);
  } finally {
    await db.$disconnect();
  }
}

describe('buildBackupFileName', () => {
  it('ローカル時刻のタイムスタンプ付きファイル名を作る', () => {
    expect(buildBackupFileName(new Date(2026, 7, 12, 9, 5, 3))).toBe(
      'ta-backup-20260812-090503.db'
    );
  });

  it('月日時分秒をゼロ埋めする', () => {
    expect(buildBackupFileName(new Date(2026, 0, 2, 3, 4, 5))).toBe('ta-backup-20260102-030405.db');
  });
});

describe('backupDatabase', () => {
  it('出力先がディレクトリならタイムスタンプ名で作る', async () => {
    const { db, dir } = await createScratchDb();
    const destDir = path.join(dir, 'backups');
    await fs.mkdir(destDir);
    try {
      const written = await backupDatabase(db, destDir);

      expect(path.dirname(written)).toBe(destDir);
      expect(path.basename(written)).toMatch(/^ta-backup-\d{8}-\d{6}\.db$/);
      expect(await readNoteBodies(written)).toEqual(['ひとつめ', 'ふたつめ']);
    } finally {
      await db.$disconnect();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('出力先がファイルパスならそのまま使う', async () => {
    const { db, dir } = await createScratchDb();
    const dest = path.join(dir, 'snapshot.db');
    try {
      const written = await backupDatabase(db, dest);

      expect(written).toBe(dest);
      expect(await readNoteBodies(dest)).toEqual(['ひとつめ', 'ふたつめ']);
    } finally {
      await db.$disconnect();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('WAL モードでも未チェックポイントの書き込みを取り込む', async () => {
    const { db, dir } = await createScratchDb();
    const dest = path.join(dir, 'snapshot.db');
    try {
      await db.$queryRawUnsafe('PRAGMA journal_mode = WAL');
      // WAL に載ったまま本体ファイルへ反映されていない行を作る
      await db.$executeRawUnsafe("INSERT INTO note (id, body) VALUES (3, 'みっつめ')");

      const written = await backupDatabase(db, dest);

      expect(await readNoteBodies(written)).toEqual(['ひとつめ', 'ふたつめ', 'みっつめ']);
    } finally {
      await db.$disconnect();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('出力先が既に存在するなら上書きせず失敗する', async () => {
    const { db, dir } = await createScratchDb();
    const dest = path.join(dir, 'snapshot.db');
    try {
      await fs.writeFile(dest, '既存の中身');

      await expect(backupDatabase(db, dest)).rejects.toThrow(/既に存在/);
      // 既存ファイルが壊されていないこと
      expect(await fs.readFile(dest, 'utf-8')).toBe('既存の中身');
    } finally {
      await db.$disconnect();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('出力先の親ディレクトリが無いなら分かるエラーにする', async () => {
    const { db, dir } = await createScratchDb();
    try {
      const dest = path.join(dir, 'missing', 'snapshot.db');

      await expect(backupDatabase(db, dest)).rejects.toThrow(/ディレクトリが存在しません/);
    } finally {
      await db.$disconnect();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
