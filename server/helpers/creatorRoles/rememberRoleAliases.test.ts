// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { HttpError } from '../HttpError';
import { rememberRoleAliases } from './rememberRoleAliases';
import type { RoleAliasItem } from './rememberRoleAliases';

// creatorRoleAlias / platform を deleteMany するため専用 numbered DB を使う（共有 test.db だと他テストと並列衝突する）
const db = createTestDb('test131.db');

let platformA = 0;
let platformB = 0;

beforeEach(async () => {
  await db.creatorRoleAlias.deleteMany();
  await db.platform.deleteMany();
  const [a, b] = await Promise.all([
    db.platform.create({ data: { name: '役割テストA' } }),
    db.platform.create({ data: { name: '役割テストB' } })
  ]);
  platformA = a.id;
  platformB = b.id;
  // db push 直後の DB はマスタが空なので、FK が要る役割は upsert で用意する
  await Promise.all([
    db.creatorType.upsert({
      where: { id: 'author' },
      update: {},
      create: { id: 'author', name: '作者' }
    }),
    db.creatorType.upsert({
      where: { id: 'illust' },
      update: {},
      create: { id: 'illust', name: 'イラスト' }
    })
  ]);
});
afterAll(async () => {
  await db.$disconnect();
});

const rows = () =>
  db.creatorRoleAlias.findMany({
    orderBy: { id: 'asc' },
    select: { platformId: true, sourceRole: true, creatorTypeId: true }
  });

const expectRejected = async (items: RoleAliasItem[]): Promise<HttpError> => {
  try {
    await rememberRoleAliases(db, items);
  } catch (e) {
    return e as HttpError;
  }
  throw new Error('拒否されなかった');
};

describe('rememberRoleAliases', () => {
  it('新規は created で行が増え、結果は items と同じ順で返る', async () => {
    const res = await rememberRoleAliases(db, [
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'author' },
      { platformId: platformA, sourceRole: 'イラスト', creatorTypeId: 'illust' }
    ]);

    expect(res).toEqual([
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'author', outcome: 'created' },
      { platformId: platformA, sourceRole: 'イラスト', creatorTypeId: 'illust', outcome: 'created' }
    ]);
    expect(await rows()).toEqual([
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'author' },
      { platformId: platformA, sourceRole: 'イラスト', creatorTypeId: 'illust' }
    ]);
  });

  it('同鍵で別 creatorTypeId は updated（行は増えない）', async () => {
    await rememberRoleAliases(db, [
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'author' }
    ]);

    const res = await rememberRoleAliases(db, [
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'illust' }
    ]);

    expect(res.map((r) => r.outcome)).toEqual(['updated']);
    expect(await rows()).toEqual([
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'illust' }
    ]);
  });

  it('同鍵で同 creatorTypeId は unchanged（行数も値も変わらない）', async () => {
    const item = { platformId: platformA, sourceRole: '原作', creatorTypeId: 'author' };
    await rememberRoleAliases(db, [item]);

    const res = await rememberRoleAliases(db, [item]);

    expect(res.map((r) => r.outcome)).toEqual(['unchanged']);
    expect(await rows()).toEqual([item]);
  });

  it('同一リクエスト内の同鍵重複は後勝ちで 1 行（結果も 1 件）', async () => {
    const res = await rememberRoleAliases(db, [
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'author' },
      { platformId: platformA, sourceRole: 'イラスト', creatorTypeId: 'illust' },
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'illust' }
    ]);

    expect(res).toEqual([
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'illust', outcome: 'created' },
      { platformId: platformA, sourceRole: 'イラスト', creatorTypeId: 'illust', outcome: 'created' }
    ]);
    expect(await rows()).toEqual([
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'illust' },
      { platformId: platformA, sourceRole: 'イラスト', creatorTypeId: 'illust' }
    ]);
  });

  it('NFD と NFC の同じ表記は正規化後に同鍵として畳む', async () => {
    const nfc = 'プロデュース'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);

    const res = await rememberRoleAliases(db, [
      { platformId: platformA, sourceRole: nfd, creatorTypeId: 'author' },
      { platformId: platformA, sourceRole: nfc, creatorTypeId: 'illust' }
    ]);

    expect(res).toEqual([
      { platformId: platformA, sourceRole: nfc, creatorTypeId: 'illust', outcome: 'created' }
    ]);
    expect(await rows()).toEqual([
      { platformId: platformA, sourceRole: nfc, creatorTypeId: 'illust' }
    ]);
  });

  it('別プラットフォームの同じ表記は別行（鍵に platform を含める）', async () => {
    const res = await rememberRoleAliases(db, [
      { platformId: platformA, sourceRole: '作者', creatorTypeId: 'author' },
      { platformId: platformB, sourceRole: '作者', creatorTypeId: 'illust' }
    ]);

    expect(res.map((r) => r.outcome)).toEqual(['created', 'created']);
    expect(await rows()).toHaveLength(2);
  });

  it('sourceRole は正規化してから書く（NFD・前後空白 → NFC・trim 済みで保存）', async () => {
    const nfc = 'プロデュース'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);

    const res = await rememberRoleAliases(db, [
      { platformId: platformA, sourceRole: `  ${nfd}  `, creatorTypeId: 'author' }
    ]);

    expect(res[0].sourceRole).toBe(nfc);
    expect(await rows()).toEqual([
      { platformId: platformA, sourceRole: nfc, creatorTypeId: 'author' }
    ]);
  });

  it('未登録の platformId は 400 で、どの item かが extra に載り、1 行も書かれない', async () => {
    const err = await expectRejected([
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'author' },
      { platformId: 999999, sourceRole: 'イラスト', creatorTypeId: 'illust' }
    ]);

    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(400);
    expect(err.extra).toEqual({
      field: 'platformId',
      index: 1,
      item: { platformId: 999999, sourceRole: 'イラスト', creatorTypeId: 'illust' }
    });
    // 先頭の正しい item も書かれていない（事前検証で全件止める）
    expect(await rows()).toEqual([]);
  });

  it('未登録の creatorTypeId は 400 で、どの item かが extra に載り、1 行も書かれない', async () => {
    const err = await expectRejected([
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'author' },
      { platformId: platformA, sourceRole: '翻訳', creatorTypeId: 'translator' }
    ]);

    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(400);
    expect(err.extra).toEqual({
      field: 'creatorTypeId',
      index: 1,
      item: { platformId: platformA, sourceRole: '翻訳', creatorTypeId: 'translator' }
    });
    expect(await rows()).toEqual([]);
  });

  it('空の items は何もせず空配列を返す', async () => {
    expect(await rememberRoleAliases(db, [])).toEqual([]);
    expect(await rows()).toEqual([]);
  });
});
