// @vitest-environment node
/**
 * 採録の実体ファイルまわりの残骸（束の宣言 / 孤立ディレクトリ / tusd の一時領域）の
 * 下見・削除の結合テスト（実 DB + 実ディレクトリ）。
 *
 * collectedFileSet を作る・消すため専用 numbered DB（test174）を使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../../test/createTestApp';
import {
  listInboxFileLeftovers,
  cleanupInboxFileLeftovers,
  INBOX_FILE_STALE_MS
} from './inboxFileLeftovers';
import { INBOX_THUMBNAIL_ORPHAN_GRACE_MS } from './inboxThumbnailOrphans';
import { fileSetDir, INBOX_FILES_DIR } from '../../inbox/files/fileSetPaths';
import { TUSD_UPLOAD_DIR_NAME } from '../../tusInfo';

const db = createTestDb('test174.db');
const NOW = Date.parse('2026-09-23T12:00:00.000Z');

let dataDir: string;
let platformId = 0;
let seq = 0;

async function createCollected(): Promise<number> {
  seq += 1;
  const externalId = `LF-${seq}`;
  const row = await db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      url: `https://example.test/${externalId}`,
      payload: JSON.stringify({ title: '採録', creators: [], tagNames: [] }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date(NOW)
    },
    select: { id: true }
  });
  return row.id;
}

/** 束の行を作る（ディレクトリは別途 mkFileSetDir で用意する） */
async function createFileSet(opts: {
  collectedId: number;
  state: 'pending' | 'complete';
  createdAt: number;
}): Promise<number> {
  const row = await db.collectedFileSet.create({
    data: {
      collectedId: opts.collectedId,
      state: opts.state,
      kind: 'images',
      manifest: '[]',
      fileCount: 0,
      totalBytes: 0n,
      collectedAt: new Date(NOW),
      createdAt: new Date(opts.createdAt),
      completedAt: opts.state === 'complete' ? new Date(opts.createdAt) : null
    },
    select: { id: true }
  });
  return row.id;
}

/** 束ディレクトリを実際に作り、中に1バイトのダミーファイルを置く */
async function mkFileSetDir(setId: number): Promise<string> {
  const dir = fileSetDir(dataDir, setId);
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, '0001.png'), 'x');
  return dir;
}

/** 任意のディレクトリの mtime を指定時刻へ */
async function setMtime(target: string, mtimeMs: number): Promise<void> {
  const t = mtimeMs / 1000;
  await fs.promises.utimes(target, t, t);
}

function tusdDir(): string {
  return path.join(dataDir, TUSD_UPLOAD_DIR_NAME);
}

/** `.tusd_uploads/<id>`（本体1バイト）+ `.info` を置き、.info の mtime を指定する */
async function seedTusdUpload(
  uploadId: string,
  metaData: Record<string, string>,
  infoMtimeMs: number
): Promise<void> {
  await fs.promises.mkdir(tusdDir(), { recursive: true });
  await fs.promises.writeFile(path.join(tusdDir(), uploadId), 'x');
  const infoPath = path.join(tusdDir(), `${uploadId}.info`);
  await fs.promises.writeFile(infoPath, JSON.stringify({ ID: uploadId, MetaData: metaData }));
  await setMtime(infoPath, infoMtimeMs);
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-leftovers-'));
  await db.collectedFileSet.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.platform.deleteMany();
  const platform = await db.platform.create({ data: { name: '実体残骸テスト' } });
  platformId = platform.id;
});

afterAll(async () => {
  await db.$disconnect();
});

describe('種別1: 24時間以上 pending のまま放置された束', () => {
  it('24時間より古い pending 束は下見・削除の対象', async () => {
    const collectedId = await createCollected();
    const setId = await createFileSet({
      collectedId,
      state: 'pending',
      createdAt: NOW - INBOX_FILE_STALE_MS - 1
    });
    const dir = await mkFileSetDir(setId);

    const preview = await listInboxFileLeftovers(dataDir, db, NOW);
    expect(preview.items).toEqual([{ kind: 'pending-expired', id: String(setId), bytes: 1 }]);

    const result = await cleanupInboxFileLeftovers(dataDir, db, NOW);
    expect(result).toEqual({ deletedCount: 1, deletedBytes: 1 });
    expect(await db.collectedFileSet.findUnique({ where: { id: setId } })).toBeNull();
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('ちょうど24時間前（境界）は対象外', async () => {
    const collectedId = await createCollected();
    const setId = await createFileSet({
      collectedId,
      state: 'pending',
      createdAt: NOW - INBOX_FILE_STALE_MS
    });
    await mkFileSetDir(setId);

    const preview = await listInboxFileLeftovers(dataDir, db, NOW);
    expect(preview.items).toEqual([]);
  });

  it('23時間前（新しい）は対象外', async () => {
    const collectedId = await createCollected();
    const setId = await createFileSet({
      collectedId,
      state: 'pending',
      createdAt: NOW - 23 * 60 * 60_000
    });
    await mkFileSetDir(setId);

    expect((await listInboxFileLeftovers(dataDir, db, NOW)).items).toEqual([]);
  });

  it('complete の束は古くても対象外（人が消す方針）', async () => {
    const collectedId = await createCollected();
    const setId = await createFileSet({
      collectedId,
      state: 'complete',
      createdAt: NOW - INBOX_FILE_STALE_MS * 10
    });
    const dir = await mkFileSetDir(setId);

    await cleanupInboxFileLeftovers(dataDir, db, NOW);
    expect(await db.collectedFileSet.findUnique({ where: { id: setId } })).not.toBeNull();
    expect(fs.existsSync(dir)).toBe(true);
  });
});

describe('種別2: 行の無い束ディレクトリ', () => {
  it('5分より古い孤立ディレクトリは対象', async () => {
    const dir = path.join(dataDir, INBOX_FILES_DIR, '999999');
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(path.join(dir, '0001.png'), 'xy');
    await setMtime(dir, NOW - INBOX_THUMBNAIL_ORPHAN_GRACE_MS - 1);

    const preview = await listInboxFileLeftovers(dataDir, db, NOW);
    expect(preview.items).toEqual([{ kind: 'orphan-dir', id: '999999', bytes: 2 }]);

    await cleanupInboxFileLeftovers(dataDir, db, NOW);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('5分未満（猶予内）は対象外', async () => {
    const dir = path.join(dataDir, INBOX_FILES_DIR, '888888');
    await fs.promises.mkdir(dir, { recursive: true });
    await setMtime(dir, NOW - INBOX_THUMBNAIL_ORPHAN_GRACE_MS + 1000);

    expect((await listInboxFileLeftovers(dataDir, db, NOW)).items).toEqual([]);
  });

  it('行がある束ディレクトリは古くても対象外', async () => {
    const collectedId = await createCollected();
    const setId = await createFileSet({ collectedId, state: 'pending', createdAt: NOW });
    const dir = await mkFileSetDir(setId);
    await setMtime(dir, NOW - INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 10);

    expect((await listInboxFileLeftovers(dataDir, db, NOW)).items).toEqual([]);
  });

  it('数値名でないディレクトリは触らない', async () => {
    const dir = path.join(dataDir, INBOX_FILES_DIR, 'not-a-number');
    await fs.promises.mkdir(dir, { recursive: true });
    await setMtime(dir, NOW - INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 10);

    await cleanupInboxFileLeftovers(dataDir, db, NOW);
    expect(fs.existsSync(dir)).toBe(true);
  });
});

describe('種別3: tusd に残った採録用アップロード', () => {
  it('束の行が無ければ .info が新しくても対象', async () => {
    const meta = { inboxSetId: '999999', inboxIndex: '0' };
    await seedTusdUpload('up-noset', meta, NOW);
    // 本体1バイト（seedTusdUpload が書く 'x'）+ .info の実サイズ
    const expectedBytes = 1 + Buffer.byteLength(JSON.stringify({ ID: 'up-noset', MetaData: meta }));

    const preview = await listInboxFileLeftovers(dataDir, db, NOW);
    expect(preview.items).toEqual([
      { kind: 'orphan-tusd-upload', id: 'up-noset', bytes: expectedBytes }
    ]);

    await cleanupInboxFileLeftovers(dataDir, db, NOW);
    expect(fs.existsSync(path.join(tusdDir(), 'up-noset'))).toBe(false);
    expect(fs.existsSync(path.join(tusdDir(), 'up-noset.info'))).toBe(false);
  });

  it('束が complete なら .info が新しくても対象', async () => {
    const collectedId = await createCollected();
    const setId = await createFileSet({ collectedId, state: 'complete', createdAt: NOW });
    await seedTusdUpload('up-complete', { inboxSetId: String(setId), inboxIndex: '0' }, NOW);

    await cleanupInboxFileLeftovers(dataDir, db, NOW);
    expect(fs.existsSync(path.join(tusdDir(), 'up-complete'))).toBe(false);
  });

  it('束が pending で .info も新しければ対象外（受信中）', async () => {
    const collectedId = await createCollected();
    const setId = await createFileSet({ collectedId, state: 'pending', createdAt: NOW });
    await seedTusdUpload('up-fresh', { inboxSetId: String(setId), inboxIndex: '0' }, NOW);

    expect((await listInboxFileLeftovers(dataDir, db, NOW)).items).toEqual([]);
  });

  it('束が pending でも .info が24時間より古ければ対象', async () => {
    const collectedId = await createCollected();
    const setId = await createFileSet({ collectedId, state: 'pending', createdAt: NOW });
    await seedTusdUpload(
      'up-stale',
      { inboxSetId: String(setId), inboxIndex: '0' },
      NOW - INBOX_FILE_STALE_MS - 1
    );

    await cleanupInboxFileLeftovers(dataDir, db, NOW);
    expect(fs.existsSync(path.join(tusdDir(), 'up-stale'))).toBe(false);
  });

  it('inboxSetId の無い（作品用の）アップロードには絶対に触らない', async () => {
    await seedTusdUpload(
      'up-content',
      { contentId: '1', slotIndex: '0' },
      NOW - INBOX_FILE_STALE_MS * 10
    );

    expect((await listInboxFileLeftovers(dataDir, db, NOW)).items).toEqual([]);
    await cleanupInboxFileLeftovers(dataDir, db, NOW);
    expect(fs.existsSync(path.join(tusdDir(), 'up-content'))).toBe(true);
  });
});

describe('下見と実行', () => {
  it('件数・バイト数が一致する（3種混在）', async () => {
    const collectedId = await createCollected();
    const expiredSetId = await createFileSet({
      collectedId,
      state: 'pending',
      createdAt: NOW - INBOX_FILE_STALE_MS - 1
    });
    await mkFileSetDir(expiredSetId);

    const orphanDir = path.join(dataDir, INBOX_FILES_DIR, '777777');
    await fs.promises.mkdir(orphanDir, { recursive: true });
    await setMtime(orphanDir, NOW - INBOX_THUMBNAIL_ORPHAN_GRACE_MS - 1);

    await seedTusdUpload('up-mixed', { inboxSetId: '555555', inboxIndex: '0' }, NOW);

    const preview = await listInboxFileLeftovers(dataDir, db, NOW);
    const result = await cleanupInboxFileLeftovers(dataDir, db, NOW);

    expect(result.deletedCount).toBe(preview.items.length);
    expect(result.deletedBytes).toBe(preview.bytes);
    expect(preview.items).toHaveLength(3);
  });

  it('下見と実行の間に束が complete になったら消さない', async () => {
    const collectedId = await createCollected();
    const setId = await createFileSet({
      collectedId,
      state: 'pending',
      createdAt: NOW - INBOX_FILE_STALE_MS - 1
    });
    const dir = await mkFileSetDir(setId);

    // 下見では対象に入る
    const preview = await listInboxFileLeftovers(dataDir, db, NOW);
    expect(preview.items).toEqual([{ kind: 'pending-expired', id: String(setId), bytes: 1 }]);

    // 下見の後、拡張の再送などで束が complete になったとする
    await db.collectedFileSet.update({ where: { id: setId }, data: { state: 'complete' } });

    // 実行は削除直前に取り直すので、complete になった束は消さない
    const result = await cleanupInboxFileLeftovers(dataDir, db, NOW);
    expect(result).toEqual({ deletedCount: 0, deletedBytes: 0 });
    expect(await db.collectedFileSet.findUnique({ where: { id: setId } })).not.toBeNull();
    expect(fs.existsSync(dir)).toBe(true);
  });
});
