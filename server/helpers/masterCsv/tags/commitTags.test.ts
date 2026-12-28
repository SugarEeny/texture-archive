// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb } from '../../../test/createTestApp';
import { commitTags, planTagWrites } from './commitTags';
import { loadTagSnapshot } from './snapshot';
import type { TagDraft } from './parseTagRow';

/**
 * tag / tagAlias / tagRelation を無条件に deleteMany するため専用 numbered DB を使う
 * （共有 test.db だと同時に走る他ファイルの行を消す）。
 */
const db = createTestDb('test129.db');

async function cleanup() {
  await db.tagAlias.deleteMany();
  await db.tagRelation.deleteMany();
  await db.tag.deleteMany();
  await db.tagCategory.deleteMany();
}

beforeEach(cleanup);
afterEach(cleanup);

function draft(over: Partial<TagDraft> & { id: number | null }): TagDraft {
  return {
    line: 2,
    title: 'X',
    categoryId: null,
    aliases: [],
    parentIds: [],
    primaryParentId: null,
    ...over
  };
}

/** 現在の DB からスナップショットを取り、drafts を1トランザクションで適用する */
async function apply(drafts: TagDraft[]) {
  const snapshot = await loadTagSnapshot(db);
  await db.$transaction(async (tx) => {
    await commitTags(tx, drafts, snapshot);
  });
}

async function titles(): Promise<string[]> {
  const rows = await db.tag.findMany({ select: { title: true }, orderBy: { id: 'asc' } });
  return rows.map((r) => r.title);
}

describe('planTagWrites', () => {
  it('変更のない行は更新に載せない', async () => {
    const a = await db.tag.create({ data: { title: 'A' } });
    const snapshot = await loadTagSnapshot(db);
    const plan = planTagWrites([draft({ id: a.id, title: 'A' })], snapshot);
    expect(plan.updates).toEqual([]);
    expect(plan.creates).toEqual([]);
  });

  it('タイトルか主たる親が変わる行だけ退避が要る', async () => {
    const parent = await db.tag.create({ data: { title: '親' } });
    const a = await db.tag.create({ data: { title: 'A' } });
    const b = await db.tag.create({ data: { title: 'B' } });
    const snapshot = await loadTagSnapshot(db);
    const plan = planTagWrites(
      [
        draft({ id: a.id, title: 'A2' }),
        draft({ id: b.id, title: 'B', aliases: ['べー'] }),
        draft({ id: parent.id, title: '親' })
      ],
      snapshot
    );
    expect(plan.updates.map((u) => [u.existing.id, u.parks])).toEqual([
      [a.id, true],
      [b.id, false]
    ]);
  });

  it('主たる親はあるが関係が無い行を「変更あり」にしない', async () => {
    // 比較の相手が生の TagRelation だと、この行は毎回書き換え対象に見えてしまう
    const parent = await db.tag.create({ data: { title: '親' } });
    const child = await db.tag.create({ data: { title: '子', primaryParentId: parent.id } });
    const snapshot = await loadTagSnapshot(db);
    const plan = planTagWrites(
      [draft({ id: child.id, title: '子', parentIds: [parent.id], primaryParentId: parent.id })],
      snapshot
    );
    expect(plan.updates).toEqual([]);
  });
});

describe('commitTags', () => {
  it('トップレベルのタイトル入れ替えが通る', async () => {
    // 行ごとの UPDATE では @@unique([title, primaryParentId]) に必ず落ちる
    const a = await db.tag.create({ data: { title: 'A' } });
    const b = await db.tag.create({ data: { title: 'B' } });
    await apply([draft({ id: a.id, title: 'B' }), draft({ id: b.id, title: 'A' })]);
    expect(await titles()).toEqual(['B', 'A']);
  });

  it('同じ親の下でのタイトル入れ替えが通る', async () => {
    const parent = await db.tag.create({ data: { title: '親' } });
    const a = await db.tag.create({ data: { title: 'A', primaryParentId: parent.id } });
    const b = await db.tag.create({ data: { title: 'B', primaryParentId: parent.id } });
    await apply([
      draft({ id: a.id, title: 'B', parentIds: [parent.id], primaryParentId: parent.id }),
      draft({ id: b.id, title: 'A', parentIds: [parent.id], primaryParentId: parent.id })
    ]);
    const rows = await db.tag.findMany({
      where: { primaryParentId: parent.id },
      select: { id: true, title: true, primaryParentId: true },
      orderBy: { id: 'asc' }
    });
    expect(rows.map((r) => r.title)).toEqual(['B', 'A']);
    // 退避した親が最終値へ戻っていること
    expect(rows.every((r) => r.primaryParentId === parent.id)).toBe(true);
  });

  it('A→B→C の連鎖改名が通る', async () => {
    const a = await db.tag.create({ data: { title: 'A' } });
    const b = await db.tag.create({ data: { title: 'B' } });
    const c = await db.tag.create({ data: { title: 'C' } });
    await apply([
      draft({ id: a.id, title: 'B' }),
      draft({ id: b.id, title: 'C' }),
      draft({ id: c.id, title: 'D' })
    ]);
    expect(await titles()).toEqual(['B', 'C', 'D']);
  });

  it('改名で空いた名前を新規行が名乗れる', async () => {
    const a = await db.tag.create({ data: { title: 'SF' } });
    await apply([draft({ id: a.id, title: 'サイエンス' }), draft({ id: null, title: 'SF' })]);
    expect((await titles()).sort()).toEqual(['SF', 'サイエンス']);
  });

  it('変更のない行には1文も発行しない', async () => {
    const a = await db.tag.create({
      data: { title: 'A', aliases: { create: [{ name: 'えー' }] } }
    });
    const before = await db.tagAlias.findMany({ where: { tagId: a.id } });
    await apply([draft({ id: a.id, title: 'A', aliases: ['えー'] })]);
    const after = await db.tagAlias.findMany({ where: { tagId: a.id } });
    expect(after).toEqual(before);
  });

  it('親と別名を全置換する', async () => {
    const p1 = await db.tag.create({ data: { title: 'P1' } });
    const p2 = await db.tag.create({ data: { title: 'P2' } });
    const child = await db.tag.create({
      data: {
        title: '子',
        parents: { create: [{ parentId: p1.id }] },
        aliases: { create: [{ name: '旧' }] }
      }
    });
    await apply([
      draft({ id: child.id, title: '子', parentIds: [p2.id], aliases: ['新1', '新2'] })
    ]);
    const parents = await db.tagRelation.findMany({ where: { childId: child.id } });
    const aliases = await db.tagAlias.findMany({
      where: { tagId: child.id },
      orderBy: { name: 'asc' }
    });
    expect(parents.map((r) => r.parentId)).toEqual([p2.id]);
    expect(aliases.map((a) => a.name)).toEqual(['新1', '新2']);
  });

  it('新規行の親と別名を同じトランザクションで作る', async () => {
    const parent = await db.tag.create({ data: { title: '親' } });
    await apply([
      draft({
        id: null,
        title: '新しい子',
        parentIds: [parent.id],
        primaryParentId: parent.id,
        aliases: ['あ']
      })
    ]);
    const created = await db.tag.findFirst({
      where: { title: '新しい子' },
      include: { parents: true, aliases: true }
    });
    expect(created?.primaryParentId).toBe(parent.id);
    expect(created?.parents.map((p) => p.parentId)).toEqual([parent.id]);
    expect(created?.aliases.map((a) => a.name)).toEqual(['あ']);
  });

  it('カテゴリーの付け替えができる', async () => {
    const category = await db.tagCategory.create({ data: { name: 'ジャンル' } });
    const a = await db.tag.create({ data: { title: 'A' } });
    await apply([draft({ id: a.id, title: 'A', categoryId: category.id })]);
    expect((await db.tag.findUnique({ where: { id: a.id } }))?.categoryId).toBe(category.id);
  });
});
