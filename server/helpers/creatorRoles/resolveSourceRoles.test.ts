// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import type { PrismaClient } from '../prismaClient';
import { resolveSourceRoles } from './resolveSourceRoles';

// creatorRoleAlias / platform を deleteMany するため専用 numbered DB を使う（共有 test.db だと他テストと並列衝突する）
const db = createTestDb('test130.db');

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

const alias = (platformId: number, sourceRole: string, creatorTypeId: string) =>
  db.creatorRoleAlias.create({ data: { platformId, sourceRole, creatorTypeId } });

describe('resolveSourceRoles', () => {
  it('対応がある表記は役割 id、無い表記は null を入力と同じ順・同じ長さで返す', async () => {
    await alias(platformA, '原作', 'author');
    await alias(platformA, 'イラスト', 'illust');

    const res = await resolveSourceRoles(db, platformA, ['イラスト', '未知の見出し', '原作']);

    expect(res).toEqual(['illust', null, 'author']);
  });

  it('同じ表記でも platformId が違えば引けない（鍵に platform を含める）', async () => {
    await alias(platformA, '原作', 'author');

    expect(await resolveSourceRoles(db, platformB, ['原作'])).toEqual([null]);
    expect(await resolveSourceRoles(db, platformA, ['原作'])).toEqual(['author']);
  });

  it('NFD 入力や前後の空白付きでも NFC 保存行に当たる（参照側でも normalizeSourceRole を通す）', async () => {
    const nfc = 'プロデュース'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    await alias(platformA, nfc, 'author');

    expect(await resolveSourceRoles(db, platformA, [nfd, `  ${nfc}  `])).toEqual([
      'author',
      'author'
    ]);
  });

  it("'CV' の登録で 'cv' は null（大小非畳込みを DB 経由でも固定）", async () => {
    await alias(platformA, 'CV', 'illust');

    expect(await resolveSourceRoles(db, platformA, ['CV', 'cv'])).toEqual(['illust', null]);
  });

  it('重複した表記を渡しても各位置に同じ結果が入る', async () => {
    await alias(platformA, '原作', 'author');

    expect(await resolveSourceRoles(db, platformA, ['原作', '原作', 'x', '原作'])).toEqual([
      'author',
      'author',
      null,
      'author'
    ]);
  });

  it('空配列は空配列で、クエリを撃たない', async () => {
    // DB は外部依存なのでスタブで「撃っていない」ことを見る
    const findMany = vi.fn();
    const stub = { creatorRoleAlias: { findMany } } as unknown as PrismaClient;

    expect(await resolveSourceRoles(stub, platformA, [])).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('何件渡しても 1 クエリで引く', async () => {
    const findMany = vi.fn().mockResolvedValue([{ sourceRole: '原作', creatorTypeId: 'author' }]);
    const stub = { creatorRoleAlias: { findMany } } as unknown as PrismaClient;

    expect(await resolveSourceRoles(stub, platformA, ['原作', '未知', '原作'])).toEqual([
      'author',
      null,
      'author'
    ]);
    expect(findMany).toHaveBeenCalledTimes(1);
  });
});
