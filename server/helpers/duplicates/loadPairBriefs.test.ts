// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { loadPairBriefs } from './loadPairBriefs';

const testDbPath = path.resolve(__dirname, '../../../prisma/test107.db');
const db = createDb(`file:${testDbPath}`);

async function make(
  files: { size: number | null; length: number | null }[] = [],
  opts: { platformId?: number | null; thumbnailPath?: string | null } = {}
): Promise<number> {
  const c = await db.content.create({
    data: {
      title: '作品',
      contentTypeId: 'manga',
      platformId: opts.platformId ?? null,
      thumbnailPath: opts.thumbnailPath ?? null
    }
  });
  if (files.length > 0) {
    await db.contentFile.createMany({
      data: files.map((f, i) => ({
        contentId: c.id,
        fileIndex: i,
        fileName: `f${i}.cbz`,
        fileSize: f.size === null ? null : BigInt(f.size),
        length: f.length
      }))
    });
  }
  return c.id;
}

beforeEach(async () => {
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.platform.upsert({
    where: { id: 1 },
    create: { id: 1, name: 'DLsite', type: 'purchase' },
    update: {}
  });
});
afterAll(async () => {
  await db.$disconnect();
});

describe('loadPairBriefs', () => {
  it('表示に要る情報を返す', async () => {
    const id = await make([{ size: 100, length: 20 }], { platformId: 1, thumbnailPath: 't.webp' });
    const m = await loadPairBriefs(db, [id]);
    const b = m.get(id)!;
    expect(b.title).toBe('作品');
    expect(b.contentTypeId).toBe('manga');
    expect(b.platformName).toBe('DLsite');
    // 内部の実パスではなく配信 URL を返す（消費側で組み立てると付け忘れる）
    expect(b.thumbnailUrl).toBe(`/api/media/${id}/thumbnail`);
    expect(b.createdAt).toBeInstanceOf(Date);
  });

  it('ファイル数・合計バイト数・合計長さを集計する', async () => {
    // 「どちらを実体の残す側にするか」の初期選択に使う
    const id = await make([
      { size: 1000, length: 100 },
      { size: 2000, length: 50 }
    ]);
    const b = (await loadPairBriefs(db, [id])).get(id)!;
    expect(b.fileCount).toBe(2);
    expect(b.totalBytes).toBe(3000);
    expect(b.totalLength).toBe(150);
  });

  it('合計バイト数は number で返す（BigInt は JSON にできない）', async () => {
    const id = await make([{ size: 5_000_000_000, length: null }]);
    const b = (await loadPairBriefs(db, [id])).get(id)!;
    expect(typeof b.totalBytes).toBe('number');
    expect(b.totalBytes).toBe(5_000_000_000);
    expect(JSON.stringify(b)).toContain('5000000000');
  });

  it('サイズや長さが未記録のファイルは 0 として足す', async () => {
    const id = await make([
      { size: null, length: null },
      { size: 500, length: 10 }
    ]);
    const b = (await loadPairBriefs(db, [id])).get(id)!;
    expect(b.fileCount).toBe(2);
    expect(b.totalBytes).toBe(500);
    expect(b.totalLength).toBe(10);
  });

  it('ファイルが無ければ 0', async () => {
    const id = await make([]);
    const b = (await loadPairBriefs(db, [id])).get(id)!;
    expect(b.fileCount).toBe(0);
    expect(b.totalBytes).toBe(0);
    expect(b.totalLength).toBe(0);
  });

  it('サムネ未設定なら null を返す', async () => {
    const id = await make([]);
    expect((await loadPairBriefs(db, [id])).get(id)!.thumbnailUrl).toBeNull();
  });

  it('プラットフォーム未設定でも落ちない', async () => {
    const id = await make([]);
    const b = (await loadPairBriefs(db, [id])).get(id)!;
    expect(b.platformId).toBeNull();
    expect(b.platformName).toBeNull();
  });

  it('存在しない id は結果に入らない', async () => {
    const id = await make([]);
    const m = await loadPairBriefs(db, [id, 999_999]);
    expect(m.size).toBe(1);
    expect(m.has(999_999)).toBe(false);
  });

  it('空なら空', async () => {
    expect((await loadPairBriefs(db, [])).size).toBe(0);
  });
});
