// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { loadScanInputs } from './loadScanInputs';
import type { AccessScope } from '../contentScope';

// 重複スキャンは定義上 DB 全体が母集団なので専用 numbered DB が要る
const testDbPath = path.resolve(__dirname, '../../../prisma/test99.db');
const db = createDb(`file:${testDbPath}`);

const ADMIN: AccessScope = {
  userId: 'scan-test-user',
  isAdmin: true,
  allowedMaturityIds: null,
  allowUnrated: true
};
const RESTRICTED: AccessScope = {
  userId: 'scan-test-user',
  isAdmin: false,
  allowedMaturityIds: ['all-ages'],
  allowUnrated: true
};

async function make(
  data: Partial<{
    contentTypeId: string;
    deletedAt: Date | null;
    parentContentId: number | null;
    fileSourceContentId: number | null;
    maturityRatingId: string | null;
  }> = {}
): Promise<number> {
  const c = await db.content.create({
    data: { title: 'scan-fixture', contentTypeId: 'manga', ...data }
  });
  return c.id;
}

async function addFp(contentId: number, hashes: string[], kind = 'image'): Promise<void> {
  await db.contentFingerprint.createMany({
    data: hashes.map((h, ordinal) => ({ contentId, kind, ordinal, hash: h }))
  });
}

beforeEach(async () => {
  await db.duplicateDismissal.deleteMany();
  // fileSourceContentId は onDelete: Restrict なので、借り手が居ると
  // content.deleteMany() が FK 違反で落ちる。先に参照を外す
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  for (const id of ['manga', 'video']) {
    await db.contentType.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
  for (const id of ['all-ages', 'r18']) {
    await db.maturityRating.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
});
afterAll(async () => {
  await db.$disconnect();
});

describe('loadScanInputs', () => {
  it('生きている親作品を母集団にする', async () => {
    const id = await make();
    const r = await loadScanInputs(db, ADMIN);
    expect(r.works.has(id)).toBe(true);
    expect(r.works.get(id)!.contentTypeId).toBe('manga');
  });

  it('ゴミ箱の作品は母集団に入れない', async () => {
    const id = await make({ deletedAt: new Date() });
    expect((await loadScanInputs(db, ADMIN)).works.has(id)).toBe(false);
  });

  it('バリアントの子は母集団に入れない（既に関係が宣言されている）', async () => {
    const parent = await make();
    const child = await make({ parentContentId: parent });
    const r = await loadScanInputs(db, ADMIN);
    expect(r.works.has(parent)).toBe(true);
    expect(r.works.has(child)).toBe(false);
  });

  it('実体を借りている作品は母集団に入れない（既に整理済み）', async () => {
    const lender = await make();
    const borrower = await make({ fileSourceContentId: lender });
    const r = await loadScanInputs(db, ADMIN);
    expect(r.works.has(lender)).toBe(true);
    expect(r.works.has(borrower)).toBe(false);
  });

  it('視聴制限で見えない作品は母集団に入れない', async () => {
    const ok = await make({ maturityRatingId: 'all-ages' });
    const ng = await make({ maturityRatingId: 'r18' });
    const r = await loadScanInputs(db, RESTRICTED);
    expect(r.works.has(ok)).toBe(true);
    expect(r.works.has(ng)).toBe(false);
  });

  it('管理者には制限が掛からない', async () => {
    const ng = await make({ maturityRatingId: 'r18' });
    expect((await loadScanInputs(db, ADMIN)).works.has(ng)).toBe(true);
  });

  it('指紋は母集団の作品ぶんだけ読む', async () => {
    const alive = await make();
    const trashed = await make({ deletedAt: new Date() });
    await addFp(alive, ['1111222233334444']);
    await addFp(trashed, ['5555666677778888']);

    const r = await loadScanInputs(db, ADMIN);
    expect(r.fingerprints).toHaveLength(1);
    expect(r.fingerprints[0].contentId).toBe(alive);
  });

  it('指紋の種別を保つ', async () => {
    const id = await make({ contentTypeId: 'video' });
    await addFp(id, ['1111222233334444'], 'video');
    const r = await loadScanInputs(db, ADMIN);
    expect(r.fingerprints[0].kind).toBe('video');
  });

  it('却下済みのペアを読む（正規化された順で引ける）', async () => {
    const a = await make();
    const b = await make();
    const [lo, hi] = a < b ? [a, b] : [b, a];
    await db.duplicateDismissal.create({ data: { contentIdA: lo, contentIdB: hi } });

    const r = await loadScanInputs(db, ADMIN);
    expect(r.isDismissed(lo, hi)).toBe(true);
    expect(r.isDismissed(hi, lo)).toBe(true); // 順序を問わない
    expect(r.isDismissed(lo, 999_999)).toBe(false);
  });

  it('作品が 1 件も無くても落ちない', async () => {
    const r = await loadScanInputs(db, ADMIN);
    expect(r.works.size).toBe(0);
    expect(r.fingerprints).toEqual([]);
  });
});
