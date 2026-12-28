// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { HttpError } from '../HttpError';
import { findPlatformByName } from '../platformLookup';
import { resolvePlatformId } from './resolvePlatformId';

// platform を deleteMany するため専用 numbered DB を使う（findPlatformByName のテストもここに同居。同じ DB を触るので 1 ファイルにまとめる）
const db = createTestDb('test226.db');

beforeEach(async () => {
  await db.platformAlias.deleteMany();
  await db.platform.deleteMany();
});

afterAll(async () => {
  await db.platformAlias.deleteMany();
  await db.platform.deleteMany();
  await db.$disconnect();
});

describe('resolvePlatformId', () => {
  it('name で当たる', async () => {
    const p = await db.platform.create({ data: { name: 'A' } });
    expect(await resolvePlatformId(db, 'A')).toBe(p.id);
  });

  it('sourceName で当たる', async () => {
    const p = await db.platform.create({ data: { name: '直した', sourceName: '元' } });
    expect(await resolvePlatformId(db, '元')).toBe(p.id);
  });

  it('別名で当たる', async () => {
    const p = await db.platform.create({ data: { name: '本名' } });
    await db.platformAlias.create({ data: { name: '旧名', platformId: p.id } });
    expect(await resolvePlatformId(db, '旧名')).toBe(p.id);
  });

  it('未登録は 400 で、作らない', async () => {
    const err = await resolvePlatformId(db, '無い').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(400);
    expect(await db.platform.count()).toBe(0);
  });
});

describe('findPlatformByName', () => {
  it('name で当たる', async () => {
    const p = await db.platform.create({ data: { name: 'A', provisional: true } });
    expect(await findPlatformByName(db, 'A')).toEqual({ id: p.id, provisional: true });
  });

  it('前後の空白を除き NFD 入力でも NFC の行を引く', async () => {
    const p = await db.platform.create({ data: { name: 'ガ' } });
    expect((await findPlatformByName(db, ` ${'ガ'.normalize('NFD')} `))?.id).toBe(p.id);
  });

  it('sourceName で当たる', async () => {
    const p = await db.platform.create({ data: { name: '直した', sourceName: '元' } });
    expect((await findPlatformByName(db, '元'))?.id).toBe(p.id);
  });

  it('別名で当たる', async () => {
    const p = await db.platform.create({ data: { name: '本名' } });
    await db.platformAlias.create({ data: { name: '旧名', platformId: p.id } });
    expect((await findPlatformByName(db, '旧名'))?.id).toBe(p.id);
  });

  it('優先は name → sourceName → 別名', async () => {
    const a = await db.platform.create({ data: { name: 'X' } });
    const b = await db.platform.create({ data: { name: 'Y', sourceName: 'X' } });
    const c = await db.platform.create({ data: { name: 'Z' } });
    await db.platformAlias.create({ data: { name: 'X', platformId: c.id } });
    await db.platformAlias.create({ data: { name: 'W', platformId: c.id } });
    expect((await findPlatformByName(db, 'X'))?.id).toBe(a.id);
    await db.platform.delete({ where: { id: a.id } });
    expect((await findPlatformByName(db, 'X'))?.id).toBe(b.id);
    await db.platform.update({ where: { id: b.id }, data: { sourceName: null } });
    expect((await findPlatformByName(db, 'X'))?.id).toBe(c.id);
  });

  it('無ければ null', async () => {
    expect(await findPlatformByName(db, '無い')).toBeNull();
  });
});
