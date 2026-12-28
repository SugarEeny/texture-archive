// @vitest-environment node
/**
 * DB 復元本体のテスト。稼働中の DB ファイルを控えで差し替え、接続・pragma・キャッシュ・
 * セッションが正しく引き継がれることを確かめる。
 *
 * **`prisma/test147.db` はこのファイル専用**（差し替えで丸ごと書き換わるため、共有 DB では
 * 他のテストを巻き添えにする）。`dbPath` は `createTestDb` と同じ解決で絶対パスにする。
 */
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { EventEmitter } from 'events';
import type { Request, Response } from 'express';
import { createDb } from '../prismaClient';
import { createTestDb } from '../../test/createTestApp';
import { backupDatabase } from '../dbBackup';
import { BackgroundTaskRegistry } from '../backgroundTasks/taskRegistry';
import { expandTagIds, resetTagRedirectCacheForTest } from '../tagRedirect';
import {
  createTransferMeter,
  flushTransferMeter,
  resetTransferMeterForTest
} from '../../middleware/transferMeter';
import { RestoreGate } from './restoreGate';
import { restoreDatabase, RestoreBusyError, RestoreRejectedError } from './restoreDatabase';

const DB_FILE = 'test147.db';
const dbPath = path.resolve(__dirname, '../../../prisma', DB_FILE);
const db = createTestDb(DB_FILE);

let dataDir: string;
let snapshotDir: string;
let gate: RestoreGate;
let registry: BackgroundTaskRegistry;

function deps(extra: Partial<Parameters<typeof restoreDatabase>[0]> = {}) {
  return { db, dataDir, dbPath, gate, registry, ...extra };
}

/** 控えを作る。`VACUUM INTO` なので稼働中の接続のまま取れる */
async function snapshot(): Promise<string> {
  return backupDatabase(db, snapshotDir);
}

/** 別の接続で開いて題名を読む（差し替え後の中身と、直前の控えの中身の両方に使う） */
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

async function seedAdmin(username = 'admin'): Promise<string> {
  const user = await db.user.create({
    data: { username, passwordHash: 'x', role: 'admin' }
  });
  return user.id;
}

async function seedContent(title: string): Promise<number> {
  const c = await db.content.create({ data: { title, contentTypeId: 'manga' } });
  return c.id;
}

/** ゲートの middleware に通して in-flight を 1 つ作る。`res.emit('close')` で解放できる */
function holdOneRequest(): { release: () => void } {
  const res = new EventEmitter() as unknown as Response;
  const req = { method: 'GET', path: '/contents' } as unknown as Request;
  gate.middleware({ exempt: () => false })(req, res, () => {});
  return { release: () => res.emit('close') };
}

beforeEach(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-restore-'));
  snapshotDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-restore-snap-'));
  gate = new RestoreGate();
  registry = new BackgroundTaskRegistry();
  resetTagRedirectCacheForTest();
  resetTransferMeterForTest();

  await db.transferHourly.deleteMany();
  await db.session.deleteMany();
  await db.tagRedirect.deleteMany();
  await db.tag.deleteMany();
  await db.content.deleteMany();
  await db.user.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await seedAdmin();
});

afterEach(async () => {
  await fs.rm(dataDir, { recursive: true, force: true });
  await fs.rm(snapshotDir, { recursive: true, force: true });
});

afterAll(async () => {
  await db.$disconnect();
});

describe('restoreDatabase', () => {
  it('控えの内容に戻り、summary に件数が入る', async () => {
    await seedContent('A');
    const file = await snapshot();
    await db.content.updateMany({ data: { title: 'B' } });

    const result = await restoreDatabase(deps(), { candidatePath: file });

    expect(await db.content.findMany()).toMatchObject([{ title: 'A' }]);
    expect(result.summary.contents).toBe(1);
    expect(gate.isClosed).toBe(false);
  });

  it('復元後に照合キーが埋まる（キーの無い世代の控えでも検索が効く）', async () => {
    await seedContent('ハロー');
    await db.$executeRawUnsafe('UPDATE contents SET title_key = NULL');
    const file = await snapshot();

    await restoreDatabase(deps(), { candidatePath: file });

    const rows = await db.$queryRawUnsafe<{ title_key: string | null }[]>(
      'SELECT title_key FROM contents'
    );
    expect(rows).toEqual([{ title_key: 'はろー' }]);
  });

  it('控えは delete モードだが、復元後は WAL に戻っている', async () => {
    const file = await snapshot();

    await restoreDatabase(deps(), { candidatePath: file });

    const rows = await db.$queryRawUnsafe<{ journal_mode: string }[]>('PRAGMA journal_mode');
    expect(rows[0]?.journal_mode).toBe('wal');
  });

  it('復元の直前に現在の DB の控えを data/backups に残し、その名前を返す', async () => {
    await seedContent('A');
    const file = await snapshot();
    await db.content.updateMany({ data: { title: 'B' } });

    const result = await restoreDatabase(deps(), { candidatePath: file });

    const names = await fs.readdir(path.join(dataDir, 'backups'));
    expect(names).toEqual([result.safetyBackup]);
    expect(result.safetyBackup).toMatch(/^ta-backup-\d{8}-\d{6}\.db$/);
    // 直前の控えには「復元前」の状態（B）が入っている
    expect(await readTitles(path.join(dataDir, 'backups', result.safetyBackup))).toEqual(['B']);
  });

  it('操作者のセッションを復元先へ作り直す（同じ user が居る時）', async () => {
    const userId = (await db.user.findFirstOrThrow()).id;
    const file = await snapshot();
    const session = await db.session.create({
      data: { id: 'sess-keep', userId, expiresAt: new Date(Date.now() + 60_000), ip: '::1' }
    });

    const result = await restoreDatabase(deps(), {
      candidatePath: file,
      keepSession: { id: session.id, userId }
    });

    expect(result.sessionKept).toBe(true);
    const kept = await db.session.findUnique({ where: { id: 'sess-keep' } });
    expect(kept).toMatchObject({ userId, ip: '::1' });
    expect(kept?.expiresAt.getTime()).toBe(session.expiresAt.getTime());
  });

  it('復元先に同じ user が居なければセッションは引き継がない', async () => {
    const file = await snapshot();
    const later = await seedAdmin('later');
    await db.session.create({
      data: { id: 'sess-gone', userId: later, expiresAt: new Date(Date.now() + 60_000) }
    });

    const result = await restoreDatabase(deps(), {
      candidatePath: file,
      keepSession: { id: 'sess-gone', userId: later }
    });

    expect(result.sessionKept).toBe(false);
    expect(await db.session.findUnique({ where: { id: 'sess-gone' } })).toBeNull();
  });

  it('バックグラウンドタスクが走っていれば断り、ファイルもゲートも触らない', async () => {
    const file = await snapshot();
    registry.start({ id: 'x', label: 'x' }, () => new Promise<string>(() => {}));
    const before = (await fs.stat(dbPath)).mtimeMs;

    await expect(restoreDatabase(deps(), { candidatePath: file })).rejects.toBeInstanceOf(
      RestoreBusyError
    );

    expect((await fs.stat(dbPath)).mtimeMs).toBe(before);
    expect(gate.isClosed).toBe(false);
  });

  it('検査で落ちる候補は断り、ゲートは開いたまま', async () => {
    const bogus = path.join(snapshotDir, 'not-a-db.db');
    await fs.writeFile(bogus, 'これは SQLite ではない');

    await expect(restoreDatabase(deps(), { candidatePath: bogus })).rejects.toBeInstanceOf(
      RestoreRejectedError
    );

    expect(gate.isClosed).toBe(false);
  });

  it('進行中のリクエストが捌けなければ断り、ゲートを開け直す', async () => {
    const file = await snapshot();
    const held = holdOneRequest();

    await expect(
      restoreDatabase(deps({ drainTimeoutMs: 30 }), { candidatePath: file })
    ).rejects.toBeInstanceOf(RestoreBusyError);

    expect(gate.isClosed).toBe(false);
    held.release();
  });

  it('開いている SSE は closeEventStreams で畳まれ、復元は 409 にならず成功する', async () => {
    const file = await snapshot();
    const held = holdOneRequest();

    await expect(
      restoreDatabase(deps({ drainTimeoutMs: 2000, closeEventStreams: () => held.release() }), {
        candidatePath: file
      })
    ).resolves.toBeDefined();

    expect(gate.isClosed).toBe(false);
  });

  it('closeEventStreams はゲートを閉じた後・drain の前に呼ばれる', async () => {
    const file = await snapshot();
    const calls: string[] = [];
    const closeSpy = vi.spyOn(gate, 'close');
    const drainSpy = vi.spyOn(gate, 'drain');
    closeSpy.mockImplementation(function (this: RestoreGate) {
      calls.push('close');
      return RestoreGate.prototype.close.call(this);
    });
    drainSpy.mockImplementation(function (this: RestoreGate, ms: number) {
      calls.push('drain');
      return RestoreGate.prototype.drain.call(this, ms);
    });

    await restoreDatabase(deps({ closeEventStreams: () => calls.push('events') }), {
      candidatePath: file
    });

    expect(calls).toEqual(['close', 'events', 'drain']);
  });

  it('復元に成功したら onRestored を 1 回呼ぶ', async () => {
    const file = await snapshot();
    const onRestored = vi.fn();
    await restoreDatabase(deps({ onRestored }), { candidatePath: file });
    expect(onRestored).toHaveBeenCalledTimes(1);
  });

  it('復元に失敗（検査落ち・進行中の処理）したら onRestored は呼ばない', async () => {
    const onRestored = vi.fn();
    const bad = path.join(snapshotDir, 'not-a-db-2.db');
    await fs.writeFile(bad, 'x');
    await expect(restoreDatabase(deps({ onRestored }), { candidatePath: bad })).rejects.toThrow();

    const file = await snapshot();
    const held = holdOneRequest();
    await expect(
      restoreDatabase(deps({ onRestored, drainTimeoutMs: 20 }), { candidatePath: file })
    ).rejects.toBeInstanceOf(RestoreBusyError);
    held.release();
    expect(onRestored).not.toHaveBeenCalled();
  });

  it('別の復元が進行中（ゲートが閉じている）なら断り、そのゲートは開けない', async () => {
    const file = await snapshot();
    gate.close();

    await expect(restoreDatabase(deps(), { candidatePath: file })).rejects.toBeInstanceOf(
      RestoreBusyError
    );

    // 自分が閉じたのではないので開けると進行中の復元を壊す
    expect(gate.isClosed).toBe(true);
  });

  it('ページ画像キャッシュを消す', async () => {
    const file = await snapshot();
    const pageCache = path.join(dataDir, '.cache', 'page', '1');
    await fs.mkdir(pageCache, { recursive: true });
    await fs.writeFile(path.join(pageCache, 'x.webp'), 'stale');

    await restoreDatabase(deps(), { candidatePath: file });

    await expect(fs.stat(path.join(dataDir, '.cache', 'page'))).rejects.toThrow();
  });

  it('TTL の無いキャッシュ（タグ統合フラグ）が復元先の値を返す', async () => {
    const from = await db.tag.create({ data: { title: '旧' } });
    const to = await db.tag.create({ data: { title: '新' } });
    await db.tagRedirect.create({
      data: { fromTagId: from.id, fromTitle: '旧', toTagId: to.id }
    });
    const file = await snapshot();
    await db.tagRedirect.deleteMany();
    // 「統合なし」を掴ませる
    expect(await expandTagIds(db, [from.id])).toEqual([[from.id]]);

    await restoreDatabase(deps(), { candidatePath: file });

    expect(await expandTagIds(db, [from.id])).toEqual([[to.id]]);
  });

  it('未フラッシュの通信量は復元先へ書かない', async () => {
    const file = await snapshot();
    const meter = createTransferMeter(db);
    const res = new EventEmitter() as unknown as Response;
    const req = {
      path: '/media/1/page',
      headers: {},
      socket: { bytesWritten: 0, bytesRead: 0 },
      user: { id: 'u', username: 'u', role: 'user' }
    } as unknown as Request;
    meter(req, res, () => {});
    (req.socket as { bytesWritten: number }).bytesWritten = 1234;
    res.emit('finish');

    await restoreDatabase(deps(), { candidatePath: file });
    await flushTransferMeter(db);

    expect(await db.transferHourly.count()).toBe(0);
  });
});
