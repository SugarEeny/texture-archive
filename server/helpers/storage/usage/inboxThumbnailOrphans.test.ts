// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createDb } from '../../prismaClient';
import {
  isOrphanThumbnailFile,
  listInboxThumbnailOrphans,
  INBOX_THUMBNAIL_ORPHAN_GRACE_MS
} from './inboxThumbnailOrphans';
import { INBOX_THUMBNAIL_DIR } from '../../inbox/collectedThumbnail';

describe('isOrphanThumbnailFile', () => {
  const now = Date.now();

  it('DB が指していれば孤児ではない', () => {
    expect(
      isOrphanThumbnailFile({
        name: 'abc.png',
        referenced: new Set(['abc.png']),
        mtimeMs: now - INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 10,
        now
      })
    ).toBe(false);
  });

  it('DB が指していなくても猶予内なら孤児ではない（投函の途中を消さないため）', () => {
    expect(
      isOrphanThumbnailFile({
        name: 'abc.png',
        referenced: new Set(),
        mtimeMs: now - 1_000,
        now
      })
    ).toBe(false);
  });

  it('DB が指しておらず十分に古ければ孤児', () => {
    expect(
      isOrphanThumbnailFile({
        name: 'abc.png',
        referenced: new Set(),
        mtimeMs: now - INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 10,
        now
      })
    ).toBe(true);
  });

  it('猶予境界ちょうど（差が猶予と等しい）は孤児とみなす', () => {
    expect(
      isOrphanThumbnailFile({
        name: 'abc.png',
        referenced: new Set(),
        mtimeMs: now - INBOX_THUMBNAIL_ORPHAN_GRACE_MS,
        now
      })
    ).toBe(true);
  });
});

describe('listInboxThumbnailOrphans', () => {
  const testDbPath = path.resolve(__dirname, '../../../../prisma/test161.db');
  const db = createDb(`file:${testDbPath}`);
  let dataDir: string;
  let platformId: number;

  const clean = async () => {
    await db.collectedMetadata.deleteMany({
      where: { externalId: { startsWith: '__inbox_thumb_orphan_test__' } }
    });
    await db.platform.deleteMany({
      where: { name: { startsWith: '__inbox_thumb_orphan_test__' } }
    });
  };

  beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-thumb-orphan-test-'));
    await clean();
    platformId = (
      await db.platform.create({
        data: { name: '__inbox_thumb_orphan_test__サイトA', type: 'purchase' }
      })
    ).id;
  });

  afterEach(async () => {
    fs.rmSync(dataDir, { recursive: true, force: true });
    await clean();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  function thumbDir(): string {
    return path.join(dataDir, ...INBOX_THUMBNAIL_DIR.split('/'));
  }

  function writeThumb(name: string, bytes: number, ageMs: number): void {
    const dir = thumbDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), Buffer.alloc(bytes));
    const t = new Date(Date.now() - ageMs);
    fs.utimesSync(path.join(dir, name), t, t);
  }

  async function seedCollected(externalId: string, thumbnailPath: string | null) {
    return db.collectedMetadata.create({
      data: {
        platformId,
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

  it('保存先ディレクトリが無ければ空を返す', async () => {
    const result = await listInboxThumbnailOrphans(dataDir, db);
    expect(result).toEqual({ items: [], bytes: 0 });
  });

  it('DB が参照しているファイルは残す', async () => {
    writeThumb('kept.png', 100, INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 10);
    await seedCollected('__inbox_thumb_orphan_test__1', `${INBOX_THUMBNAIL_DIR}/kept.png`);

    const result = await listInboxThumbnailOrphans(dataDir, db);

    expect(result).toEqual({ items: [], bytes: 0 });
  });

  it('未参照で十分に古いファイルだけを孤児として返す', async () => {
    writeThumb('orphan.png', 100, INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 10);
    writeThumb('fresh.png', 50, 1_000);
    await seedCollected('__inbox_thumb_orphan_test__2', null);

    const result = await listInboxThumbnailOrphans(dataDir, db);

    expect(result.items).toEqual([{ name: 'orphan.png', bytes: 100 }]);
    expect(result.bytes).toBe(100);
  });

  it('bytes は複数の孤児の合計', async () => {
    writeThumb('a.png', 30, INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 10);
    writeThumb('b.png', 70, INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 10);

    const result = await listInboxThumbnailOrphans(dataDir, db);

    expect(result.items.map((item) => item.name).sort()).toEqual(['a.png', 'b.png']);
    expect(result.bytes).toBe(100);
  });

  it('直下のディレクトリは無視する', async () => {
    fs.mkdirSync(path.join(thumbDir(), 'subdir'), { recursive: true });
    fs.writeFileSync(path.join(thumbDir(), 'subdir', 'inner.png'), Buffer.alloc(10));

    const result = await listInboxThumbnailOrphans(dataDir, db);

    expect(result).toEqual({ items: [], bytes: 0 });
  });

  it('now を注入できる（現在時刻に依存しない）', async () => {
    const dir = thumbDir();
    fs.mkdirSync(dir, { recursive: true });
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    fs.writeFileSync(path.join(dir, 'orphan.png'), Buffer.alloc(10));
    fs.utimesSync(path.join(dir, 'orphan.png'), createdAt, createdAt);

    const justAfter = createdAt.getTime() + 1_000;
    const longAfter = createdAt.getTime() + INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 10;

    expect(await listInboxThumbnailOrphans(dataDir, db, justAfter)).toEqual({
      items: [],
      bytes: 0
    });
    expect(await listInboxThumbnailOrphans(dataDir, db, longAfter)).toEqual({
      items: [{ name: 'orphan.png', bytes: 10 }],
      bytes: 10
    });
  });
});
