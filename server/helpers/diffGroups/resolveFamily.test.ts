// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { resolveFamily } from './resolveFamily';

// content を無条件 deleteMany するため専用 numbered DB（test163）
const testDbPath = path.resolve(__dirname, '../../../prisma/test163.db');
const db = createDb(`file:${testDbPath}`);

beforeEach(async () => {
  // fileSourceContentId は Restrict FK。deleteMany が自己参照に引っかからないよう先に切る
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'cg' },
    create: { id: 'cg', name: 'CG集' },
    update: {}
  });
  await db.maturityRating.upsert({
    where: { id: 'general' },
    create: { id: 'general', name: '全年齢' },
    update: {}
  });
});

afterAll(async () => {
  await db.$disconnect();
});

describe('resolveFamily', () => {
  it('本体 id を渡すと、子が id 昇順で memberIndex 1.. に並ぶ', async () => {
    const root = await db.content.create({ data: { title: 'root', contentTypeId: 'cg' } });
    const childB = await db.content.create({
      data: { title: 'child-b', contentTypeId: 'cg', parentContentId: root.id }
    });
    const childA = await db.content.create({
      data: { title: 'child-a', contentTypeId: 'cg', parentContentId: root.id }
    });
    // childA の id は childB より大きいので、id 昇順なら childB → childA の順になる

    const family = await resolveFamily(db, root.id);
    expect(family).not.toBeNull();
    expect(family!.rootId).toBe(root.id);
    expect(family!.members.map((m) => m.contentId)).toEqual([root.id, childB.id, childA.id]);
    expect(family!.members.map((m) => m.memberIndex)).toEqual([0, 1, 2]);
  });

  it('子 id を渡しても、本体 id を渡したときと同じ rootId・members になる', async () => {
    const root = await db.content.create({ data: { title: 'root', contentTypeId: 'cg' } });
    const child = await db.content.create({
      data: { title: 'child', contentTypeId: 'cg', parentContentId: root.id }
    });

    const byRoot = await resolveFamily(db, root.id);
    const byChild = await resolveFamily(db, child.id);
    expect(byChild).toEqual(byRoot);
  });

  it('論理削除された子は members に入らない', async () => {
    const root = await db.content.create({ data: { title: 'root', contentTypeId: 'cg' } });
    const alive = await db.content.create({
      data: { title: 'alive', contentTypeId: 'cg', parentContentId: root.id }
    });
    await db.content.create({
      data: {
        title: 'deleted',
        contentTypeId: 'cg',
        parentContentId: root.id,
        deletedAt: new Date()
      }
    });

    const family = await resolveFamily(db, root.id);
    expect(family!.members.map((m) => m.contentId)).toEqual([root.id, alive.id]);
  });

  it('本体が論理削除済みなら null', async () => {
    const root = await db.content.create({
      data: { title: 'root', contentTypeId: 'cg', deletedAt: new Date() }
    });

    expect(await resolveFamily(db, root.id)).toBeNull();
  });

  it('存在しない id は null', async () => {
    expect(await resolveFamily(db, 999999)).toBeNull();
  });

  it('実体の借り手の子は members に入らない', async () => {
    const root = await db.content.create({ data: { title: 'root', contentTypeId: 'cg' } });
    const lender = await db.content.create({
      data: { title: 'lender-child', contentTypeId: 'cg', parentContentId: root.id }
    });
    await db.content.create({
      data: {
        title: 'borrower-child',
        contentTypeId: 'cg',
        parentContentId: root.id,
        fileSourceContentId: lender.id
      }
    });

    const family = await resolveFamily(db, root.id);
    expect(family!.members.map((m) => m.contentId)).toEqual([root.id, lender.id]);
  });

  it('本体自身が借り手でも memberIndex 0 として残る（家族の代表は要る）', async () => {
    const lender = await db.content.create({ data: { title: 'lender', contentTypeId: 'cg' } });
    const root = await db.content.create({
      data: { title: 'root-borrower', contentTypeId: 'cg', fileSourceContentId: lender.id }
    });
    const child = await db.content.create({
      data: { title: 'child', contentTypeId: 'cg', parentContentId: root.id }
    });

    const family = await resolveFamily(db, root.id);
    expect(family!.members.map((m) => m.contentId)).toEqual([root.id, child.id]);
    expect(family!.members[0].memberIndex).toBe(0);
  });

  it('members に contentTypeId・path・maturityRatingId・updatedAt が入る', async () => {
    const root = await db.content.create({
      data: {
        title: 'root',
        contentTypeId: 'cg',
        path: 'contents/other/root',
        maturityRatingId: 'general'
      }
    });

    const family = await resolveFamily(db, root.id);
    const member = family!.members[0];
    expect(member.contentTypeId).toBe('cg');
    expect(member.path).toBe('contents/other/root');
    expect(member.maturityRatingId).toBe('general');
    expect(member.updatedAt).toBeInstanceOf(Date);
  });
});
