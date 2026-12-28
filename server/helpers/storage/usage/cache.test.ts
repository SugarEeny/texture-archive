// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createDb } from '../../prismaClient';
import {
  getStorageUsage,
  invalidateStorageUsageCache,
  resetStorageUsageCacheForTest
} from './cache';

const testDbPath = path.resolve(__dirname, '../../../../prisma/test55.db');
const db = createDb(`file:${testDbPath}`);
let dir: string;

const clean = async () => {
  await db.content.deleteMany({ where: { title: { startsWith: '__cache_test__' } } });
};

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-usagecache-test-'));
  resetStorageUsageCacheForTest();
  await clean();
});

afterEach(async () => {
  fs.rmSync(dir, { recursive: true, force: true });
  await clean();
});

afterAll(async () => {
  await db.$disconnect();
});

function mkFile(relPath: string, bytes: number): void {
  const abs = path.join(dir, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, Buffer.alloc(bytes));
}

describe('getStorageUsage', () => {
  it('走査結果を返す', async () => {
    mkFile('.cache/page/1/0-light.webp', 40);

    const result = await getStorageUsage(dir, db);

    expect(result.buckets.cachePage).toBe(40);
    expect(result.scannedAt).toBeTruthy();
  });

  it('2 回目はディスクを再走査しない', async () => {
    mkFile('.cache/page/1/0-light.webp', 40);
    const first = await getStorageUsage(dir, db);

    // キャッシュが効いていればディスクを増やしても結果は変わらない
    mkFile('.cache/page/1/1-light.webp', 1000);
    const second = await getStorageUsage(dir, db);

    expect(second.buckets.cachePage).toBe(first.buckets.cachePage);
  });

  it('invalidate 後は再走査する', async () => {
    mkFile('.cache/page/1/0-light.webp', 40);
    await getStorageUsage(dir, db);
    mkFile('.cache/page/1/1-light.webp', 1000);

    invalidateStorageUsageCache();
    const after = await getStorageUsage(dir, db);

    expect(after.buckets.cachePage).toBe(1040);
  });

  it('force 指定で再走査する', async () => {
    mkFile('.cache/page/1/0-light.webp', 40);
    await getStorageUsage(dir, db);
    mkFile('.cache/page/1/1-light.webp', 1000);

    const forced = await getStorageUsage(dir, db, { force: true });

    expect(forced.buckets.cachePage).toBe(1040);
  });

  it('同時に呼んでも走査は 1 回だけ（in-flight を共有する）', async () => {
    mkFile('.cache/page/1/0-light.webp', 40);

    const [a, b, c] = await Promise.all([
      getStorageUsage(dir, db),
      getStorageUsage(dir, db),
      getStorageUsage(dir, db)
    ]);

    // 同一オブジェクトが返る＝走査が 1 回に畳まれている
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it('走査中の force は進行中の走査を共有する（再スキャン連打で並走させない）', async () => {
    mkFile('.cache/page/1/0-light.webp', 40);

    const [a, b] = await Promise.all([
      getStorageUsage(dir, db),
      getStorageUsage(dir, db, { force: true })
    ]);

    expect(b).toBe(a);
  });

  it('DB の path から作品別バイト数を解決する', async () => {
    await db.contentType.upsert({
      where: { id: 'manga' },
      update: {},
      create: { id: 'manga', name: '漫画' }
    });
    const content = await db.content.create({
      data: { title: '__cache_test__a', contentTypeId: 'manga', path: 'contents/other/777' }
    });
    mkFile('contents/other/777/book.cbz', 250);

    const result = await getStorageUsage(dir, db);

    expect(result.bytesByContentId.get(content.id)).toBe(250);
    expect(result.buckets.contents).toBe(250);
  });

  // ファイルを持たない作品（finalize 前・記事など）は path が無いが、サムネイルは作成時に
  // 既定の置き場 contents/{id}/.meta へ書かれる。path だけで引くと「管理外のファイル」に出ていた
  it('path が無い作品は既定の置き場 contents/{id} を自分の分として数える', async () => {
    await db.contentType.upsert({
      where: { id: 'manga' },
      update: {},
      create: { id: 'manga', name: '漫画' }
    });
    const content = await db.content.create({
      data: { title: '__cache_test__nopath', contentTypeId: 'manga' }
    });
    mkFile(`contents/${content.id}/.meta/thumbnail.webp`, 30);

    const result = await getStorageUsage(dir, db);

    expect(result.bytesByContentId.get(content.id)).toBe(30);
    expect(result.orphans).toEqual([]);
  });
});
