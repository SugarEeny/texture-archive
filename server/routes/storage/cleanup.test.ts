// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createDb } from '../../helpers/prismaClient';
import { createStorageCleanupRouter } from './cleanup';
import { errorHandler } from '../../middleware/errorHandler';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { createWriteGuard } from '../../helpers/writeGuard';
import { resetStorageUsageCacheForTest } from '../../helpers/storage/usage/cache';
import { TRANSCODE_STALE_MS } from '../../helpers/storage/usage/transcodeLeftovers';
import { INBOX_THUMBNAIL_ORPHAN_GRACE_MS } from '../../helpers/storage/usage/inboxThumbnailOrphans';
import { INBOX_THUMBNAIL_DIR } from '../../helpers/inbox/collectedThumbnail';
import { INBOX_FILE_STALE_MS } from '../../helpers/storage/usage/inboxFileLeftovers';
import { fileSetDir } from '../../helpers/inbox/files/fileSetPaths';

const PROFILE_KEY = 'c'.repeat(32);

const testDbPath = path.resolve(__dirname, '../../../prisma/test57.db');
const db = createDb(`file:${testDbPath}`);
let dataDir: string;

const clean = async () => {
  await db.content.deleteMany({ where: { title: { startsWith: '__cleanup_test__' } } });
  await db.collectedMetadata.deleteMany({
    where: { externalId: { startsWith: '__cleanup_test__' } }
  });
  await db.platform.deleteMany({ where: { name: { startsWith: '__cleanup_test__' } } });
};

function buildApp(
  auth: express.RequestHandler,
  activeDirs: Set<string> = new Set()
): express.Express {
  const app = express();
  app.use(express.json());
  app.use(auth);
  // 本番と同じく writeGuard も通す（fail-closed の二重防御を再現）
  app.use('/api', createWriteGuard());
  app.use(
    '/api',
    createStorageCleanupRouter(db, dataDir, () => activeDirs)
  );
  app.use(errorHandler);
  return app;
}

/** 受け皿のプロフィール画像（creator-profiles）を置き、mtime を古くする。data 相対パスを返す */
function mkProfileImage(name: string, bytes: number, ageMs: number): string {
  const dir = path.join(dataDir, '.inbox', 'creator-profiles', PROFILE_KEY);
  fs.mkdirSync(dir, { recursive: true });
  const abs = path.join(dir, name);
  fs.writeFileSync(abs, Buffer.alloc(bytes));
  const t = (Date.now() - ageMs) / 1000;
  fs.utimesSync(abs, t, t);
  return `.inbox/creator-profiles/${PROFILE_KEY}/${name}`;
}

function profileImageExists(rel: string): boolean {
  return fs.existsSync(path.join(dataDir, ...rel.split('/')));
}

async function seedCreatorProfile(iconPath: string): Promise<void> {
  const platform = await db.platform.create({ data: { name: '__cleanup_test__profile' } });
  await db.collectedCreatorProfile.create({
    data: {
      platformId: platform.id,
      creatorExternalId: 'c1',
      name: 'n',
      iconPath,
      lastSeenAt: new Date()
    }
  });
}

function mkStaging(contentId: number, bytes: number): void {
  const abs = path.join(dataDir, '.staging', String(contentId), 'slot_0');
  fs.mkdirSync(abs, { recursive: true });
  fs.writeFileSync(path.join(abs, 'upload.bin'), Buffer.alloc(bytes));
}

function mkTusInfo(contentId: number): void {
  const abs = path.join(dataDir, '.tusd_uploads');
  fs.mkdirSync(abs, { recursive: true });
  fs.writeFileSync(
    path.join(abs, `up-${contentId}.info`),
    JSON.stringify({ ID: `up-${contentId}`, MetaData: { contentId: String(contentId) } })
  );
}

function mkTranscode(name: string, bytes: number, ageMs: number): void {
  const abs = path.join(dataDir, '.transcode', name);
  fs.mkdirSync(abs, { recursive: true });
  fs.writeFileSync(path.join(abs, 'seg_0.m4s'), Buffer.alloc(bytes));
  const t = new Date(Date.now() - ageMs);
  fs.utimesSync(abs, t, t);
}

function mkPageCache(contentId: number, bytes: number): void {
  const abs = path.join(dataDir, '.cache', 'page', String(contentId));
  fs.mkdirSync(abs, { recursive: true });
  fs.writeFileSync(path.join(abs, '0-light.webp'), Buffer.alloc(bytes));
}

/** `.inbox/thumbnails` 直下にファイルを置き、mtime を ageMs だけ過去にずらす */
function mkInboxThumbnail(name: string, bytes: number, ageMs: number): void {
  const dir = path.join(dataDir, ...INBOX_THUMBNAIL_DIR.split('/'));
  fs.mkdirSync(dir, { recursive: true });
  const abs = path.join(dir, name);
  fs.writeFileSync(abs, Buffer.alloc(bytes));
  const t = new Date(Date.now() - ageMs);
  fs.utimesSync(abs, t, t);
}

/** DB が `thumbnailPath` で参照する採録行を1件作る（platform も併せて作成） */
async function seedCollectedThumbnail(
  externalId: string,
  thumbnailPath: string | null
): Promise<void> {
  const platform = await db.platform.create({
    data: { name: `__cleanup_test__${externalId}`, type: 'purchase' }
  });
  await db.collectedMetadata.create({
    data: {
      platformId: platform.id,
      externalId,
      url: `https://example.test/${externalId}`,
      payload: JSON.stringify({ title: 't', creators: [], tagNames: [] }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date('2026-09-01T00:00:00.000Z'),
      thumbnailPath
    }
  });
}

/** 束（CollectedFileSet）の行とディレクトリを1つ作る。platform/collectedMetadata も併せて作成する */
async function seedFileSet(opts: {
  externalId: string;
  state: 'pending' | 'complete';
  createdAt: Date;
  bytes: number;
}): Promise<{ setId: number; dir: string }> {
  const platform = await db.platform.create({ data: { name: opts.externalId } });
  const collected = await db.collectedMetadata.create({
    data: {
      platformId: platform.id,
      externalId: opts.externalId,
      url: `https://example.test/${opts.externalId}`,
      payload: JSON.stringify({ title: 't', creators: [], tagNames: [] }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date('2026-09-01T00:00:00.000Z')
    }
  });
  const row = await db.collectedFileSet.create({
    data: {
      collectedId: collected.id,
      state: opts.state,
      kind: 'images',
      manifest: '[]',
      fileCount: 0,
      totalBytes: 0n,
      collectedAt: new Date('2026-09-01T00:00:00.000Z'),
      createdAt: opts.createdAt,
      completedAt: opts.state === 'complete' ? opts.createdAt : null
    },
    select: { id: true }
  });
  const dir = fileSetDir(dataDir, row.id);
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, '0001.png'), Buffer.alloc(opts.bytes));
  return { setId: row.id, dir };
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-cleanup-test-'));
  resetStorageUsageCacheForTest();
  await clean();
  await ensureTestUser(db);
});

afterEach(async () => {
  fs.rmSync(dataDir, { recursive: true, force: true });
  await clean();
});

afterAll(async () => {
  await db.$disconnect();
});

describe('GET /api/storage/cleanup-targets', () => {
  it('ページキャッシュ・staging 残骸・transcode 孤立・採録サムネイル孤児・実体ファイル残骸をまとめて返す', async () => {
    mkPageCache(1, 40);
    mkStaging(999_101, 120);
    mkTranscode('stale_0_1', 70, TRANSCODE_STALE_MS * 2);
    mkInboxThumbnail('orphan.png', 30, INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 2);
    await seedFileSet({
      externalId: '__cleanup_test__expired',
      state: 'pending',
      createdAt: new Date(Date.now() - INBOX_FILE_STALE_MS - 1000),
      bytes: 15
    });

    const res = await request(buildApp(stubAuth())).get('/api/storage/cleanup-targets');

    expect(res.status).toBe(200);
    expect(res.body.pageCache).toEqual({ bytes: 40 });
    expect(res.body.staging.items).toEqual([
      { contentId: 999_101, bytes: 120, reason: 'no-content' }
    ]);
    expect(res.body.transcode.items).toEqual([{ name: 'stale_0_1', bytes: 70 }]);
    expect(res.body.inboxThumbnails).toEqual({ count: 1, bytes: 30 });
    expect(res.body.inboxFiles).toEqual({ count: 1, bytes: 15 });
  });

  it('プロフィール・プラン画像の孤児の件数と容量を inboxProfileImages で返す', async () => {
    mkProfileImage('icon-orphan.png', 12, INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 2);

    const res = await request(buildApp(stubAuth())).get('/api/storage/cleanup-targets');

    expect(res.status).toBe(200);
    expect(res.body.inboxProfileImages).toEqual({ count: 1, bytes: 12 });
  });
});

describe('DELETE /api/storage/page-cache', () => {
  it('admin はページキャッシュを丸ごと削除できる', async () => {
    mkPageCache(1, 40);
    mkPageCache(2, 60);

    const res = await request(buildApp(stubAuth())).delete('/api/storage/page-cache');

    expect(res.status).toBe(200);
    expect(res.body.deletedBytes).toBe(100);
    expect(fs.existsSync(path.join(dataDir, '.cache', 'page'))).toBe(false);
  });

  it('role=user は 403', async () => {
    mkPageCache(1, 40);

    const res = await request(buildApp(stubAuth({ role: 'user' }))).delete(
      '/api/storage/page-cache'
    );

    expect(res.status).toBe(403);
    expect(fs.existsSync(path.join(dataDir, '.cache', 'page'))).toBe(true);
  });
});

describe('DELETE /api/storage/staging', () => {
  it('残骸だけを削除する', async () => {
    mkStaging(999_102, 120);

    const res = await request(buildApp(stubAuth()))
      .delete('/api/storage/staging')
      .send({ contentIds: [999_102] });

    expect(res.status).toBe(200);
    expect(res.body.deleted).toEqual([999_102]);
    expect(res.body.deletedBytes).toBe(120);
    expect(fs.existsSync(path.join(dataDir, '.staging', '999102'))).toBe(false);
  });

  it('受信中になった staging は id 指定されても削除せず skipped に入れる', async () => {
    // 一覧取得〜削除の間にアップロードが始まったケース。サーバー側で再判定する
    mkStaging(999_103, 120);
    mkTusInfo(999_103);

    const res = await request(buildApp(stubAuth()))
      .delete('/api/storage/staging')
      .send({ contentIds: [999_103] });

    expect(res.status).toBe(200);
    expect(res.body.deleted).toEqual([]);
    expect(res.body.skipped).toEqual([{ contentId: 999_103, reason: 'not-leftover' }]);
    expect(fs.existsSync(path.join(dataDir, '.staging', '999103'))).toBe(true);
  });

  it('contentIds が不正なら 400', async () => {
    const res = await request(buildApp(stubAuth()))
      .delete('/api/storage/staging')
      .send({ contentIds: ['../../etc'] });

    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.issues)).toBe(true);
  });

  it('role=user は 403', async () => {
    mkStaging(999_104, 120);

    const res = await request(buildApp(stubAuth({ role: 'user' })))
      .delete('/api/storage/staging')
      .send({ contentIds: [999_104] });

    expect(res.status).toBe(403);
    expect(fs.existsSync(path.join(dataDir, '.staging', '999104'))).toBe(true);
  });
});

describe('DELETE /api/storage/transcode', () => {
  it('アクティブなセッションは消さず、古い孤立だけ削除する', async () => {
    mkTranscode('stale_0_1', 70, TRANSCODE_STALE_MS * 2);
    mkTranscode('active_0_2', 90, TRANSCODE_STALE_MS * 2);

    const res = await request(buildApp(stubAuth(), new Set(['active_0_2']))).delete(
      '/api/storage/transcode'
    );

    expect(res.status).toBe(200);
    expect(res.body.deleted).toEqual(['stale_0_1']);
    expect(res.body.deletedBytes).toBe(70);
    expect(fs.existsSync(path.join(dataDir, '.transcode', 'stale_0_1'))).toBe(false);
    // 再生中のセッションを壊さないことがこの機能の要
    expect(fs.existsSync(path.join(dataDir, '.transcode', 'active_0_2'))).toBe(true);
  });

  it('role=user は 403', async () => {
    mkTranscode('stale_0_1', 70, TRANSCODE_STALE_MS * 2);

    const res = await request(buildApp(stubAuth({ role: 'user' }))).delete(
      '/api/storage/transcode'
    );

    expect(res.status).toBe(403);
    expect(fs.existsSync(path.join(dataDir, '.transcode', 'stale_0_1'))).toBe(true);
  });
});

describe('DELETE /api/storage/inbox-thumbnails', () => {
  it('未参照で古い孤児だけを削除し、DB が参照するファイルは残す', async () => {
    mkInboxThumbnail('orphan.png', 30, INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 2);
    mkInboxThumbnail('kept.png', 50, INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 2);
    await seedCollectedThumbnail('__cleanup_test__kept', `${INBOX_THUMBNAIL_DIR}/kept.png`);

    const res = await request(buildApp(stubAuth())).delete('/api/storage/inbox-thumbnails');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deletedCount: 1, deletedBytes: 30 });
    expect(fs.existsSync(path.join(dataDir, ...INBOX_THUMBNAIL_DIR.split('/'), 'orphan.png'))).toBe(
      false
    );
    expect(fs.existsSync(path.join(dataDir, ...INBOX_THUMBNAIL_DIR.split('/'), 'kept.png'))).toBe(
      true
    );
  });

  it('一覧取得〜削除の間に DB が参照し始めたファイルは消えない', async () => {
    // ハンドラを叩く前に thumbnailPath を書いて、削除直前の再判定を固定する
    mkInboxThumbnail('became-referenced.png', 40, INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 2);
    await seedCollectedThumbnail(
      '__cleanup_test__became-referenced',
      `${INBOX_THUMBNAIL_DIR}/became-referenced.png`
    );

    const res = await request(buildApp(stubAuth())).delete('/api/storage/inbox-thumbnails');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deletedCount: 0, deletedBytes: 0 });
    expect(
      fs.existsSync(path.join(dataDir, ...INBOX_THUMBNAIL_DIR.split('/'), 'became-referenced.png'))
    ).toBe(true);
  });

  it('猶予内の新しいファイルは削除しない（投函の途中を消さない）', async () => {
    mkInboxThumbnail('just-written.png', 20, 1_000);

    const res = await request(buildApp(stubAuth())).delete('/api/storage/inbox-thumbnails');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deletedCount: 0, deletedBytes: 0 });
    expect(
      fs.existsSync(path.join(dataDir, ...INBOX_THUMBNAIL_DIR.split('/'), 'just-written.png'))
    ).toBe(true);
  });

  it('role=user は 403 で実ファイルが残る', async () => {
    mkInboxThumbnail('orphan.png', 30, INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 2);

    const res = await request(buildApp(stubAuth({ role: 'user' }))).delete(
      '/api/storage/inbox-thumbnails'
    );

    expect(res.status).toBe(403);
    expect(fs.existsSync(path.join(dataDir, ...INBOX_THUMBNAIL_DIR.split('/'), 'orphan.png'))).toBe(
      true
    );
  });
});

describe('DELETE /api/storage/inbox-files', () => {
  it('24時間以上 pending のまま放置された束だけを削除し、新しい束は残す', async () => {
    const expired = await seedFileSet({
      externalId: '__cleanup_test__expired',
      state: 'pending',
      createdAt: new Date(Date.now() - INBOX_FILE_STALE_MS - 1000),
      bytes: 15
    });
    const fresh = await seedFileSet({
      externalId: '__cleanup_test__fresh',
      state: 'pending',
      createdAt: new Date(),
      bytes: 20
    });

    const res = await request(buildApp(stubAuth())).delete('/api/storage/inbox-files');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deletedCount: 1, deletedBytes: 15 });
    expect(await db.collectedFileSet.findUnique({ where: { id: expired.setId } })).toBeNull();
    expect(fs.existsSync(expired.dir)).toBe(false);
    expect(await db.collectedFileSet.findUnique({ where: { id: fresh.setId } })).not.toBeNull();
    expect(fs.existsSync(fresh.dir)).toBe(true);
  });

  it('complete の束は消さない', async () => {
    const completed = await seedFileSet({
      externalId: '__cleanup_test__completed',
      state: 'complete',
      createdAt: new Date(Date.now() - INBOX_FILE_STALE_MS * 10),
      bytes: 25
    });

    const res = await request(buildApp(stubAuth())).delete('/api/storage/inbox-files');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deletedCount: 0, deletedBytes: 0 });
    expect(await db.collectedFileSet.findUnique({ where: { id: completed.setId } })).not.toBeNull();
    expect(fs.existsSync(completed.dir)).toBe(true);
  });

  it('role=user は 403 で実体が残る', async () => {
    const expired = await seedFileSet({
      externalId: '__cleanup_test__expired_user',
      state: 'pending',
      createdAt: new Date(Date.now() - INBOX_FILE_STALE_MS - 1000),
      bytes: 15
    });

    const res = await request(buildApp(stubAuth({ role: 'user' }))).delete(
      '/api/storage/inbox-files'
    );

    expect(res.status).toBe(403);
    expect(await db.collectedFileSet.findUnique({ where: { id: expired.setId } })).not.toBeNull();
    expect(fs.existsSync(expired.dir)).toBe(true);
  });
});

describe('DELETE /api/storage/inbox-profile-images', () => {
  it('孤児だけ消し、参照中のファイルは残す', async () => {
    const orphan = mkProfileImage('icon-orphan.png', 12, INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 2);
    const kept = mkProfileImage('icon-kept.png', 8, INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 2);
    await seedCreatorProfile(kept);

    const res = await request(buildApp(stubAuth())).delete('/api/storage/inbox-profile-images');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deletedCount: 1, deletedBytes: 12 });
    expect(profileImageExists(orphan)).toBe(false);
    expect(profileImageExists(kept)).toBe(true);
  });

  it('role=user は 403 で実ファイルが残る', async () => {
    const orphan = mkProfileImage('icon-orphan.png', 12, INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 2);

    const res = await request(buildApp(stubAuth({ role: 'user' }))).delete(
      '/api/storage/inbox-profile-images'
    );

    expect(res.status).toBe(403);
    expect(profileImageExists(orphan)).toBe(true);
  });
});
