// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { Prisma } from '../prismaClient';
import { ensureInboxPlatform } from './ensureInboxPlatform';

// platform を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test224.db');

beforeEach(async () => {
  await db.platformAlias.deleteMany();
  await db.platformDomain.deleteMany();
  await db.platform.deleteMany();
});

afterAll(async () => {
  await db.platform.deleteMany();
  await db.$disconnect();
});

describe('ensureInboxPlatform', () => {
  it('name が一致する行はそのまま返す（作らない・provisional は行の値）', async () => {
    const p = await db.platform.create({ data: { name: 'サイトA', provisional: true } });
    const r = await ensureInboxPlatform(db, { name: 'サイトA', type: 'purchase' });
    expect(r).toEqual({ id: p.id, provisional: true, created: false });
    expect(await db.platform.count()).toBe(1);
  });

  it('NFD 入力でも NFC の行を引く', async () => {
    const p = await db.platform.create({ data: { name: 'ガ' } });
    const r = await ensureInboxPlatform(db, { name: 'ガ'.normalize('NFD'), type: 'purchase' });
    expect(r.id).toBe(p.id);
  });

  it('sourceName が一致する行へ寄せる（人が name を直した後）', async () => {
    const p = await db.platform.create({
      data: { name: '直した名前', sourceName: '拡張の名前', provisional: false }
    });
    const r = await ensureInboxPlatform(db, { name: '拡張の名前', type: 'purchase' });
    expect(r).toEqual({ id: p.id, provisional: false, created: false });
  });

  it('name と sourceName が別の行に当たったら name を優先する', async () => {
    const byName = await db.platform.create({ data: { name: 'X' } });
    await db.platform.create({ data: { name: 'Y', sourceName: 'X' } });
    const r = await ensureInboxPlatform(db, { name: 'X', type: 'purchase' });
    expect(r.id).toBe(byName.id);
  });

  it('別名で当たれば新しく作らない', async () => {
    const p = await db.platform.create({ data: { name: '本名' } });
    await db.platformAlias.create({ data: { name: '旧名', platformId: p.id } });
    const r = await ensureInboxPlatform(db, { name: '旧名', type: 'purchase' });
    expect(r).toEqual({ id: p.id, provisional: false, created: false });
    expect(await db.platform.count()).toBe(1);
  });

  it('name と別名がぶつかったら name が先', async () => {
    const byName = await db.platform.create({ data: { name: 'X' } });
    const other = await db.platform.create({ data: { name: 'Z' } });
    await db.platformAlias.create({ data: { name: 'X', platformId: other.id } });
    const r = await ensureInboxPlatform(db, { name: 'X', type: 'purchase' });
    expect(r.id).toBe(byName.id);
  });

  it('url のホストが PlatformDomain に当たればその行へ寄せる（親ドメインへのフォールバック）', async () => {
    const p = await db.platform.create({ data: { name: '登録済み' } });
    await db.platformDomain.create({ data: { platformId: p.id, domain: 'example.com' } });
    const r = await ensureInboxPlatform(db, {
      name: '別名のサイト',
      url: 'https://sub.example.com/item/1',
      type: 'purchase'
    });
    expect(r).toEqual({ id: p.id, provisional: false, created: false });
    expect(await db.platform.count()).toBe(1);
  });

  it('www. 付きの登録でも、人ごとのサブドメインの url をその行へ寄せる', async () => {
    const p = await db.platform.create({ data: { name: '登録済み' } });
    await db.platformDomain.create({ data: { platformId: p.id, domain: 'www.example.com' } });
    const r = await ensureInboxPlatform(db, {
      name: '別名のサイト',
      url: 'https://creator.example.com/posts/1',
      type: 'subscription'
    });
    expect(r).toMatchObject({ id: p.id, created: false });
  });

  it('候補の順で最初に当たったもの（完全一致が親ドメインより優先）', async () => {
    const parent = await db.platform.create({ data: { name: '親' } });
    const exact = await db.platform.create({ data: { name: '完全' } });
    await db.platformDomain.create({ data: { platformId: parent.id, domain: 'example.com' } });
    await db.platformDomain.create({ data: { platformId: exact.id, domain: 'a.example.com' } });
    const r = await ensureInboxPlatform(db, {
      name: '新',
      url: 'https://a.example.com/x',
      type: 'purchase'
    });
    expect(r.id).toBe(exact.id);
  });

  it('どれにも当たらなければ仮登録で作る（nameKey も補完・ドメインは作らない）', async () => {
    const r = await ensureInboxPlatform(db, {
      name: '新サイト',
      url: 'https://new.example.org/a',
      type: 'subscription'
    });
    expect(r).toMatchObject({ provisional: true, created: true });
    const row = await db.platform.findUniqueOrThrow({ where: { id: r.id } });
    expect(row).toMatchObject({
      name: '新サイト',
      sourceName: '新サイト',
      type: 'subscription',
      provisional: true
    });
    const keys = await db.$queryRaw<{ name_key: string | null }[]>(
      Prisma.sql`SELECT name_key FROM platforms WHERE id = ${r.id}`
    );
    expect(keys[0].name_key).toBeTruthy();
    expect(await db.platformDomain.count()).toBe(0);
  });

  it('url が無い / 不正でも仮登録できる', async () => {
    const a = await ensureInboxPlatform(db, { name: 'U1', url: null, type: 'purchase' });
    const b = await ensureInboxPlatform(db, { name: 'U2', url: 'not a url', type: 'purchase' });
    expect(a.created && b.created).toBe(true);
  });

  it('2 回目は作らず同じ行（provisional=true）を返す', async () => {
    const first = await ensureInboxPlatform(db, { name: '再投函', type: 'purchase' });
    const second = await ensureInboxPlatform(db, { name: '再投函', type: 'purchase' });
    expect(second).toEqual({ id: first.id, provisional: true, created: false });
  });

  it('create が P2002 で負けたら引き直して勝った行を返す', async () => {
    const won = await db.platform.create({ data: { name: '競合', sourceName: '競合' } });
    // 1 回目の検索だけ空振りさせ、create で衝突させる
    const spy = vi.spyOn(db.platform, 'findUnique').mockResolvedValueOnce(null);
    spy.mockResolvedValueOnce(null);
    const r = await ensureInboxPlatform(db, { name: '競合', type: 'purchase' });
    spy.mockRestore();
    expect(r).toEqual({ id: won.id, provisional: false, created: false });
  });

  it('P2002 以外のエラーは投げ直す', async () => {
    const err = new Prisma.PrismaClientKnownRequestError('x', {
      code: 'P2003',
      clientVersion: 'test'
    });
    const spy = vi.spyOn(db.platform, 'create').mockRejectedValueOnce(err);
    await expect(ensureInboxPlatform(db, { name: 'E', type: 'purchase' })).rejects.toBe(err);
    spy.mockRestore();
  });

  it('P2002 でも引き直して行が無ければ投げ直す', async () => {
    const err = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'test'
    });
    const spy = vi.spyOn(db.platform, 'create').mockRejectedValueOnce(err);
    await expect(ensureInboxPlatform(db, { name: 'F', type: 'purchase' })).rejects.toBe(err);
    spy.mockRestore();
  });

  it('並列 5 本の投函でも行は 1 つ', async () => {
    const rs = await Promise.all(
      Array.from({ length: 5 }, () => ensureInboxPlatform(db, { name: '並列', type: 'purchase' }))
    );
    expect(new Set(rs.map((r) => r.id)).size).toBe(1);
    expect(await db.platform.count()).toBe(1);
  });
});

describe('ensureInboxPlatform: 申告された種別（declaredType）', () => {
  const typeOf = async (id: number) =>
    (await db.platform.findUniqueOrThrow({ where: { id } })).type;

  it('仮登録を作るときは申告を優先する', async () => {
    const r = await ensureInboxPlatform(db, {
      name: 'SNS サイト',
      type: 'purchase',
      declaredType: 'social_media'
    });
    expect(r.created).toBe(true);
    expect(await typeOf(r.id)).toBe('social_media');
  });

  it('申告が無ければ推定の種別で作る', async () => {
    const r = await ensureInboxPlatform(db, { name: '推定', type: 'subscription' });
    expect(await typeOf(r.id)).toBe('subscription');
  });

  it('仮登録の行は申告に合わせて種別を直す（結果の形は変わらない）', async () => {
    const p = await db.platform.create({
      data: { name: '誤推定', type: 'purchase', provisional: true }
    });
    const r = await ensureInboxPlatform(db, {
      name: '誤推定',
      type: 'purchase',
      declaredType: 'social_media'
    });
    expect(r).toEqual({ id: p.id, provisional: true, created: false });
    expect(await typeOf(p.id)).toBe('social_media');
  });

  it('確認済みの行は種別を変えない', async () => {
    const p = await db.platform.create({
      data: { name: '確認済み', type: 'purchase', provisional: false }
    });
    await ensureInboxPlatform(db, {
      name: '確認済み',
      type: 'purchase',
      declaredType: 'social_media'
    });
    expect(await typeOf(p.id)).toBe('purchase');
  });

  it('別名で当たった仮登録の行も直す', async () => {
    const p = await db.platform.create({
      data: { name: '本名', type: 'purchase', provisional: true }
    });
    await db.platformAlias.create({ data: { name: '別名', platformId: p.id } });
    await ensureInboxPlatform(db, { name: '別名', type: 'purchase', declaredType: 'subscription' });
    expect(await typeOf(p.id)).toBe('subscription');
  });

  it('ドメインで当たった仮登録の行も直す', async () => {
    const p = await db.platform.create({
      data: { name: 'ドメイン行', type: 'purchase', provisional: true }
    });
    await db.platformDomain.create({ data: { platformId: p.id, domain: 'sns.example.com' } });
    await ensureInboxPlatform(db, {
      name: '知らない名前',
      url: 'https://sns.example.com/post/1',
      type: 'purchase',
      declaredType: 'social_media'
    });
    expect(await typeOf(p.id)).toBe('social_media');
  });

  it('sourceName で当たった仮登録の行も直す', async () => {
    const p = await db.platform.create({
      data: { name: '直した名前', sourceName: '拡張の名前', type: 'purchase', provisional: true }
    });
    await ensureInboxPlatform(db, {
      name: '拡張の名前',
      type: 'purchase',
      declaredType: 'social_media'
    });
    expect(await typeOf(p.id)).toBe('social_media');
  });

  it('申告が無ければ仮登録の行も変えない', async () => {
    const p = await db.platform.create({
      data: { name: '触らない', type: 'social_media', provisional: true }
    });
    await ensureInboxPlatform(db, { name: '触らない', type: 'purchase' });
    expect(await typeOf(p.id)).toBe('social_media');
  });

  it('申告と同じなら書かない', async () => {
    const p = await db.platform.create({
      data: { name: '同じ', type: 'social_media', provisional: true }
    });
    const spy = vi.spyOn(db.platform, 'update');
    await ensureInboxPlatform(db, { name: '同じ', type: 'purchase', declaredType: 'social_media' });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(await typeOf(p.id)).toBe('social_media');
  });

  it('P2002 で負けて勝った行を返す経路でも、仮登録の種別を直す', async () => {
    const won = await db.platform.create({
      data: { name: '競合2', sourceName: '競合2', type: 'purchase', provisional: true }
    });
    const err = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'test'
    });
    // 最初の検索は空振り、create で衝突させ、引き直しで勝った行に当たる
    const find = vi.spyOn(db.platform, 'findUnique');
    find.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    const create = vi.spyOn(db.platform, 'create').mockRejectedValueOnce(err);
    const r = await ensureInboxPlatform(db, {
      name: '競合2',
      type: 'purchase',
      declaredType: 'social_media'
    });
    find.mockRestore();
    create.mockRestore();
    expect(r.id).toBe(won.id);
    expect(await typeOf(won.id)).toBe('social_media');
  });
});
