// @vitest-environment node
/**
 * バックアップ（控え）の一覧・ダウンロード・検査・復元の HTTP の口。
 *
 * 復元は `prisma/test148.db` そのものを差し替えるため **このファイル専用**。
 * 差し替えの中身（pragma / セッション / キャッシュ）は `helpers/backup/restoreDatabase.test.ts` が
 * 固定しており、ここは HTTP の入出力（ステータス・ヘッダ・一時ファイルの後始末・権限）だけを見る。
 */
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { createTestDb } from '../test/createTestApp';
import { errorHandler } from '../middleware/errorHandler';
import { backupDatabase } from '../helpers/dbBackup';
import { backupDirOf, ensureBackupDir } from '../helpers/backup/importBackup';
import { RestoreGate } from '../helpers/backup/restoreGate';
import { BackgroundTaskRegistry } from '../helpers/backgroundTasks/taskRegistry';
import { createBackupsRouter } from './backups';

const DB_FILE = 'test148.db';
const dbPath = path.resolve(__dirname, '../../prisma', DB_FILE);
const db = createTestDb(DB_FILE);

let dataDir: string;
let gate: RestoreGate;
let registry: BackgroundTaskRegistry;
let currentUser: { id: string; username: string; role: string } | null = null;
/** テストごとに上限を下げて 413 を作る（実物の 1GiB を送らない） */
let uploadMaxBytes: number | undefined;

// createTestApp は errorHandler を routes より先に登録する作りのため使えない（export.test.ts と同じ）
const app = express();
app.use((req: Request, _res: Response, next: NextFunction) => {
  if (currentUser) {
    req.user = currentUser;
    req.session = { id: 'sess-1' };
  }
  next();
});
app.use('/api', (req, res, next) =>
  createBackupsRouter({ db, dataDir, dbPath, gate, registry, uploadMaxBytes })(req, res, next)
);
app.get('/api/other', (_req, res) => {
  res.json({ ok: true });
});
app.use(errorHandler);

/**
 * `data/backups/` に控えを 1 つ置き、ファイル名を返す。
 * 名前は固定の古い時刻にする — 復元が直前に取る控えは「今」の秒で命名されるので、
 * 同じ秒に作った控えと名前がぶつかって `backupDatabase` が拒否する
 */
async function seedBackup(name = 'ta-backup-20260101-000000.db'): Promise<string> {
  const dir = await ensureBackupDir(dataDir);
  const snapshot = await backupDatabase(db, path.join(dataDir, 'snapshot.db'));
  await fs.rename(snapshot, path.join(dir, name));
  return name;
}

async function readTitles(file: string): Promise<string[]> {
  const other = createDb(`file:${file}`);
  try {
    const rows = await other.$queryRawUnsafe<{ title: string }[]>(
      'SELECT title FROM contents ORDER BY id'
    );
    return rows.map((r) => r.title);
  } finally {
    await other.$disconnect();
  }
}

async function listRestoreTemp(): Promise<string[]> {
  try {
    return await fs.readdir(path.join(dataDir, '.staging', 'restore'));
  } catch {
    return [];
  }
}

const postRaw = (url: string, body: Buffer | string) =>
  request(app).post(url).set('Content-Type', 'application/octet-stream').send(body);

beforeEach(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-backups-route-'));
  gate = new RestoreGate();
  registry = new BackgroundTaskRegistry();
  currentUser = { id: 'admin-1', username: 'root', role: 'admin' };
  uploadMaxBytes = undefined;

  await db.session.deleteMany();
  await db.content.deleteMany();
  await db.user.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.user.create({
    data: { id: 'admin-1', username: 'root', passwordHash: 'x', role: 'admin' }
  });
});

afterEach(async () => {
  currentUser = null;
  await fs.rm(dataDir, { recursive: true, force: true });
});

afterAll(async () => {
  await db.$disconnect();
});

describe('GET /api/backups', () => {
  it('置き場が無ければ空', async () => {
    const res = await request(app).get('/api/backups');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ backups: [] });
  });

  it('自分の命名の .db だけを新しい順に返し、人が置いたファイルは出さない', async () => {
    const dir = await ensureBackupDir(dataDir);
    await fs.writeFile(path.join(dir, 'ta-backup-20260101-000000.db'), 'old');
    await fs.writeFile(path.join(dir, 'ta-backup-20260301-000000.db'), 'newer');
    await fs.writeFile(path.join(dir, 'manual.db'), 'x');
    await fs.writeFile(path.join(dir, 'notes.txt'), 'x');

    const res = await request(app).get('/api/backups');

    expect(res.status).toBe(200);
    expect(res.body.backups.map((b: { name: string }) => b.name)).toEqual([
      'ta-backup-20260301-000000.db',
      'ta-backup-20260101-000000.db'
    ]);
    expect(res.body.backups[0]).toMatchObject({ bytes: 5 });
    expect(typeof res.body.backups[0].createdAt).toBe('string');
  });
});

describe('GET /api/backups/:name', () => {
  it('控えをそのままダウンロードできる', async () => {
    const name = await seedBackup();
    const original = await fs.readFile(path.join(backupDirOf(dataDir), name));

    const res = await request(app).get(`/api/backups/${name}`).responseType('blob');

    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toBe(`attachment; filename="${name}"`);
    expect(res.headers['content-type']).toMatch(/application\/octet-stream/);
    expect(Buffer.compare(res.body as Buffer, original)).toBe(0);
  });

  it('無い名前は 404、命名規則に合わない名前は 400（パスを組み立てない）', async () => {
    expect((await request(app).get('/api/backups/ta-backup-20250101-000000.db')).status).toBe(404);
    expect((await request(app).get('/api/backups/..%2Fsettings.json')).status).toBe(400);
    expect((await request(app).get('/api/backups/manual.db')).status).toBe(400);
  });
});

describe('GET /api/backups/:name/inspect', () => {
  it('検査結果を返す（何も書かない）', async () => {
    const name = await seedBackup();

    const res = await request(app).get(`/api/backups/${name}/inspect`);

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.summary).toMatchObject({ adminUsers: 1, contents: 0 });
  });

  it('無い名前は 404', async () => {
    const res = await request(app).get('/api/backups/ta-backup-20250101-000000.db/inspect');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/backups/inspect（手元のファイル）', () => {
  it('本文のファイルを検査し、一時ファイルを残さない', async () => {
    const name = await seedBackup();
    const bytes = await fs.readFile(path.join(backupDirOf(dataDir), name));

    const res = await postRaw('/api/backups/inspect', bytes);

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(await listRestoreTemp()).toEqual([]);
  });

  it('SQLite でなければ ok:false を 200 で返す（画面が理由を見せる）', async () => {
    const res = await postRaw('/api/backups/inspect', 'これは SQLite ではない');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: false, reason: 'SQLite のファイルではありません' });
    expect(await listRestoreTemp()).toEqual([]);
  });

  it('空の本文は 400', async () => {
    const res = await postRaw('/api/backups/inspect', Buffer.alloc(0));
    expect(res.status).toBe(400);
  });

  it('上限を超える本文は 413 で、一時ファイルを残さない', async () => {
    uploadMaxBytes = 16;

    const res = await postRaw('/api/backups/inspect', Buffer.alloc(32, 1));

    expect(res.status).toBe(413);
    expect(await listRestoreTemp()).toEqual([]);
  });
});

describe('POST /api/backups/:name/restore', () => {
  it('控えで復元し、直前の控えが一覧に増える', async () => {
    await db.content.create({ data: { title: 'A', contentTypeId: 'manga' } });
    const name = await seedBackup();
    await db.content.updateMany({ data: { title: 'B' } });

    const res = await request(app).post(`/api/backups/${name}/restore`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ sessionKept: false, summary: { contents: 1 } });
    expect(res.body.safetyBackup).toMatch(/^ta-backup-\d{8}-\d{6}\.db$/);
    expect(await readTitles(dbPath)).toEqual(['A']);

    const list = await request(app).get('/api/backups');
    expect(list.body.backups.map((b: { name: string }) => b.name)).toContain(res.body.safetyBackup);
    expect(gate.isClosed).toBe(false);
  });

  it('検査で落ちる控えは 400 で理由を返す', async () => {
    const dir = await ensureBackupDir(dataDir);
    await fs.writeFile(path.join(dir, 'ta-backup-20260101-000000.db'), 'これは SQLite ではない');

    const res = await request(app).post('/api/backups/ta-backup-20260101-000000.db/restore');

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('SQLite のファイルではありません');
  });

  it('バックグラウンドタスクが走っていれば 409', async () => {
    const name = await seedBackup();
    registry.start({ id: 'x', label: 'x' }, () => new Promise<string>(() => {}));

    const res = await request(app).post(`/api/backups/${name}/restore`);

    expect(res.status).toBe(409);
  });

  it('無い名前は 404', async () => {
    const res = await request(app).post('/api/backups/ta-backup-20250101-000000.db/restore');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/backups/restore（手元のファイル）', () => {
  it('本文のファイルで復元し、一時ファイルを残さない', async () => {
    await db.content.create({ data: { title: 'A', contentTypeId: 'manga' } });
    const name = await seedBackup();
    const bytes = await fs.readFile(path.join(backupDirOf(dataDir), name));
    await db.content.updateMany({ data: { title: 'B' } });

    const res = await postRaw('/api/backups/restore', bytes);

    expect(res.status).toBe(200);
    expect(res.body.summary).toMatchObject({ contents: 1 });
    expect(await readTitles(dbPath)).toEqual(['A']);
    expect(await listRestoreTemp()).toEqual([]);
  });

  it('検査で落ちる本文は 400 で、一時ファイルを残さない', async () => {
    const res = await postRaw('/api/backups/restore', 'これは SQLite ではない');

    expect(res.status).toBe(400);
    expect(await listRestoreTemp()).toEqual([]);
  });
});

describe('権限', () => {
  it('admin 以外は 403、未認証は 401', async () => {
    currentUser = { id: 'user-1', username: 'viewer', role: 'user' };
    expect((await request(app).get('/api/backups')).status).toBe(403);

    currentUser = null;
    expect((await request(app).get('/api/backups')).status).toBe(401);
  });

  it('requireAdmin は /backups 配下だけにスコープされている', async () => {
    currentUser = { id: 'user-1', username: 'viewer', role: 'user' };
    expect((await request(app).get('/api/other')).status).toBe(200);
  });
});
