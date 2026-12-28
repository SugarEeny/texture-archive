// @vitest-environment node
/**
 * DB 復元の検査ヘルパのテスト。
 *
 * content / user を deleteMany するため専用 numbered DB（test146）を使う。
 * 候補ファイルは `backupDatabase`（VACUUM INTO）で現行 DB から複製すると
 * スキーマが一致する状態で作れるため、それを起点に壊す/変えて各ケースを作る。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../test/createTestApp';
import { createDb } from '../prismaClient';
import { backupDatabase } from '../dbBackup';
import { validateBackupFile } from './validateBackupFile';
import { diffSchemaShapes, type SchemaShape } from './schemaShape';

const db = createTestDb('test146.db');
let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-restore-validate-'));
  // test146 は専用 DB なので無条件 deleteMany してよい
  await db.content.deleteMany();
  await db.user.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    update: {},
    create: { id: 'manga', name: '漫画' }
  });
  await db.user.create({ data: { username: 'admin1', passwordHash: 'x', role: 'admin' } });
  await db.user.create({ data: { username: 'user1', passwordHash: 'x', role: 'user' } });
  await db.content.create({ data: { title: '作品1', contentTypeId: 'manga' } });
  await db.content.create({ data: { title: '作品2', contentTypeId: 'manga' } });
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

/** 現行 test146 のスナップショット（スキーマが一致した候補）を1つ作る */
async function makeCandidate(): Promise<string> {
  return backupDatabase(db, tmpDir);
}

/** 隣に -wal / -shm が残っていないか（$disconnect 漏れの検出用） */
async function siblingLockFiles(filePath: string): Promise<string[]> {
  const dir = path.dirname(filePath);
  const base = path.basename(filePath);
  const entries = await fs.readdir(dir);
  return entries.filter((n) => n === `${base}-wal` || n === `${base}-shm`);
}

describe('validateBackupFile', () => {
  it('正常な候補は ok:true で summary を返す', async () => {
    const candidate = await makeCandidate();

    const result = await validateBackupFile(candidate, db);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    expect(result.summary.users).toBe(2);
    expect(result.summary.adminUsers).toBe(1);
    expect(result.summary.contents).toBe(2);
    expect(result.summary.sizeBytes).toBeGreaterThan(0);
    expect(typeof result.summary.journalMode).toBe('string');
    expect(result.summary.journalMode.length).toBeGreaterThan(0);
  });

  it('候補を開いた後、隣に -wal / -shm を残さない', async () => {
    const candidate = await makeCandidate();

    await validateBackupFile(candidate, db);

    expect(await siblingLockFiles(candidate)).toEqual([]);
  });

  it('ファイルが存在しないなら読めない理由を返す', async () => {
    const result = await validateBackupFile(path.join(tmpDir, 'does-not-exist.db'), db);

    expect(result).toEqual({ ok: false, reason: 'ファイルを読めません' });
  });

  it('SQLite 形式でないファイルは弾く', async () => {
    const notSqlite = path.join(tmpDir, 'not-sqlite.db');
    await fs.writeFile(notSqlite, 'これはただのテキストファイルです'.repeat(4));

    const result = await validateBackupFile(notSqlite, db);

    expect(result).toEqual({ ok: false, reason: 'SQLite のファイルではありません' });
  });

  it('壊れたファイルは整合性エラーとして弾く', async () => {
    const candidate = await makeCandidate();
    const broken = path.join(tmpDir, 'broken.db');
    await fs.copyFile(candidate, broken);
    // ヘッダ（先頭100バイト）は残し、直後の1ページぶんをゼロ埋めして本体を壊す
    const handle = await fs.open(broken, 'r+');
    try {
      await handle.write(Buffer.alloc(4096), 0, 4096, 100);
    } finally {
      await handle.close();
    }

    const result = await validateBackupFile(broken, db);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.reason).toBe('ファイルが壊れています');
  });

  it('列が増えているとスキーマ差分として弾く', async () => {
    const candidate = await makeCandidate();
    const altered = createDb(`file:${candidate}`);
    try {
      await altered.$executeRawUnsafe('ALTER TABLE contents ADD COLUMN zzz TEXT');
    } finally {
      await altered.$disconnect();
    }

    const result = await validateBackupFile(candidate, db);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.reason).toBe('スキーマが現在のサーバーと違います');
    expect(result.details?.some((line) => line.includes('contents') && line.includes('+zzz'))).toBe(
      true
    );
  });

  it('テーブルが丸ごと無いとスキーマ差分として弾く', async () => {
    const candidate = await makeCandidate();
    const altered = createDb(`file:${candidate}`);
    try {
      await altered.$executeRawUnsafe('DROP TABLE contents');
    } finally {
      await altered.$disconnect();
    }

    const result = await validateBackupFile(candidate, db);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.reason).toBe('スキーマが現在のサーバーと違います');
    expect(result.details?.some((line) => line.includes('テーブル contents がありません'))).toBe(
      true
    );
  });

  it('管理者が0人なら復元不可の理由を返す', async () => {
    const candidate = await makeCandidate();
    const altered = createDb(`file:${candidate}`);
    try {
      await altered.$executeRawUnsafe("DELETE FROM users WHERE role = 'admin'");
    } finally {
      await altered.$disconnect();
    }

    const result = await validateBackupFile(candidate, db);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.reason).toContain('管理者');
  });
});

describe('diffSchemaShapes', () => {
  const base: SchemaShape = {
    tables: {
      users: {
        columns: [
          { name: 'id', type: 'TEXT', notnull: 1, dfltValue: null, pk: 1 },
          { name: 'role', type: 'TEXT', notnull: 1, dfltValue: "'user'", pk: 0 }
        ],
        indexes: [{ name: 'users_role_idx', unique: false, columns: ['role'] }]
      },
      contents: {
        columns: [{ name: 'id', type: 'INTEGER', notnull: 1, dfltValue: null, pk: 1 }],
        indexes: []
      }
    }
  };

  it('完全に一致すれば空配列', () => {
    const candidate: SchemaShape = JSON.parse(JSON.stringify(base));
    expect(diffSchemaShapes(base, candidate)).toEqual([]);
  });

  it('候補にテーブルが無ければ欠落として報告する', () => {
    const candidate: SchemaShape = { tables: { users: base.tables.users } };
    expect(diffSchemaShapes(base, candidate)).toEqual(['テーブル contents がありません']);
  });

  it('候補に余分なテーブルがあれば報告する', () => {
    const candidate: SchemaShape = {
      tables: { ...base.tables, extra: { columns: [], indexes: [] } }
    };
    expect(diffSchemaShapes(base, candidate)).toEqual(['余分なテーブル extra']);
  });

  it('列が違えば +/- 付きで報告する', () => {
    const candidate: SchemaShape = JSON.parse(JSON.stringify(base));
    candidate.tables.contents.columns.push({
      name: 'title',
      type: 'TEXT',
      notnull: 0,
      dfltValue: null,
      pk: 0
    });
    expect(diffSchemaShapes(base, candidate)).toEqual(['contents の列が違います: +title']);
  });

  it('索引が違えば報告する', () => {
    const candidate: SchemaShape = JSON.parse(JSON.stringify(base));
    candidate.tables.users.indexes[0].unique = true;
    expect(diffSchemaShapes(base, candidate)).toEqual(['users の索引 users_role_idx が違います']);
  });
});
