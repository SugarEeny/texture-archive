// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { persistDiffGroups, readDiffGroupRows } from './persistDiffGroups';
import { DIFF_GROUP_VERSION } from './diffGroupConstants';
import type { DiffGroup } from './types';

// content / contentDiffGroupMember を無条件 deleteMany するため専用 numbered DB（test162）
const testDbPath = path.resolve(__dirname, '../../../prisma/test162.db');
const db = createDb(`file:${testDbPath}`);

async function makeFamily(): Promise<{ rootId: number; childId: number }> {
  const root = await db.content.create({ data: { title: 'root', contentTypeId: 'cg' } });
  const child = await db.content.create({
    data: { title: 'diff pack', contentTypeId: 'cg', parentContentId: root.id }
  });
  return { rootId: root.id, childId: child.id };
}

function groupsFor(rootId: number, childId: number): DiffGroup[] {
  const page = (contentId: number, memberIndex: number, entryIndex: number) => ({
    contentId,
    memberIndex,
    fileIndex: 0,
    entryIndex,
    filePath: 'content.cbz',
    fileName: `${entryIndex + 1}.jpg`
  });
  return [
    { groupNo: 0, pages: [page(rootId, 0, 2), page(rootId, 0, 3), page(childId, 1, 0)] },
    { groupNo: 1, pages: [page(rootId, 0, 7), page(childId, 1, 4)] }
  ];
}

beforeEach(async () => {
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'cg' },
    create: { id: 'cg', name: 'CG集' },
    update: {}
  });
});

afterAll(async () => {
  await db.$disconnect();
});

describe('persistDiffGroups', () => {
  it('保存した行が同じ内容で読み戻せ、本体に計算状態が立つ', async () => {
    const { rootId, childId } = await makeFamily();
    await persistDiffGroups(db, rootId, groupsFor(rootId, childId), 'computed');

    const rows = await readDiffGroupRows(db, rootId);
    expect(rows).toEqual([
      {
        contentId: rootId,
        groupNo: 0,
        fileIndex: 0,
        entryIndex: 2,
        filePath: 'content.cbz',
        fileName: '3.jpg'
      },
      {
        contentId: rootId,
        groupNo: 0,
        fileIndex: 0,
        entryIndex: 3,
        filePath: 'content.cbz',
        fileName: '4.jpg'
      },
      {
        contentId: childId,
        groupNo: 0,
        fileIndex: 0,
        entryIndex: 0,
        filePath: 'content.cbz',
        fileName: '1.jpg'
      },
      {
        contentId: rootId,
        groupNo: 1,
        fileIndex: 0,
        entryIndex: 7,
        filePath: 'content.cbz',
        fileName: '8.jpg'
      },
      {
        contentId: childId,
        groupNo: 1,
        fileIndex: 0,
        entryIndex: 4,
        filePath: 'content.cbz',
        fileName: '5.jpg'
      }
    ]);
    const root = await db.content.findUniqueOrThrow({ where: { id: rootId } });
    expect(root.diffGroupVersion).toBe(DIFF_GROUP_VERSION);
    expect(root.diffGroupedAt).not.toBeNull();
    expect(root.diffGroupsEditedAt).toBeNull();
    // 状態列は本体だけが持つ
    const child = await db.content.findUniqueOrThrow({ where: { id: childId } });
    expect(child.diffGroupVersion).toBeNull();
  });

  it('同じ家族を 2 回保存しても行は増えない（全消し → 全書き）', async () => {
    const { rootId, childId } = await makeFamily();
    await persistDiffGroups(db, rootId, groupsFor(rootId, childId), 'computed');
    await persistDiffGroups(db, rootId, groupsFor(rootId, childId), 'computed');
    expect(await db.contentDiffGroupMember.count({ where: { rootContentId: rootId } })).toBe(5);
  });

  // 「未計算」と「0 組だった」を行数では区別できないので版で区別する
  it('0 グループでも本体に版が立つ', async () => {
    const { rootId } = await makeFamily();
    await persistDiffGroups(db, rootId, [], 'computed');
    const root = await db.content.findUniqueOrThrow({ where: { id: rootId } });
    expect(root.diffGroupVersion).toBe(DIFF_GROUP_VERSION);
    expect(await readDiffGroupRows(db, rootId)).toEqual([]);
  });

  it('edited は行を差し替えて修正の印だけ立て、版と計算日時は据え置く', async () => {
    const { rootId, childId } = await makeFamily();
    await persistDiffGroups(db, rootId, groupsFor(rootId, childId), 'computed');
    const before = await db.content.findUniqueOrThrow({ where: { id: rootId } });

    const [first] = groupsFor(rootId, childId);
    await persistDiffGroups(db, rootId, [first], 'edited');

    const after = await db.content.findUniqueOrThrow({ where: { id: rootId } });
    expect(after.diffGroupsEditedAt).not.toBeNull();
    expect(after.diffGroupVersion).toBe(before.diffGroupVersion);
    expect(after.diffGroupedAt?.getTime()).toBe(before.diffGroupedAt?.getTime());
    expect((await readDiffGroupRows(db, rootId)).map((r) => r.groupNo)).toEqual([0, 0, 0]);
  });

  it('computed で保存し直すと手動修正の印は消える', async () => {
    const { rootId, childId } = await makeFamily();
    await persistDiffGroups(db, rootId, groupsFor(rootId, childId), 'edited');
    await persistDiffGroups(db, rootId, groupsFor(rootId, childId), 'computed');
    const root = await db.content.findUniqueOrThrow({ where: { id: rootId } });
    expect(root.diffGroupsEditedAt).toBeNull();
  });

  it('子を物理削除すると子のページの行だけ消える（Cascade）', async () => {
    const { rootId, childId } = await makeFamily();
    await persistDiffGroups(db, rootId, groupsFor(rootId, childId), 'computed');
    await db.content.delete({ where: { id: childId } });
    const rows = await readDiffGroupRows(db, rootId);
    expect(rows.map((r) => r.contentId)).toEqual([rootId, rootId, rootId]);
  });

  it('別の家族の行は消さない', async () => {
    const a = await makeFamily();
    const b = await makeFamily();
    await persistDiffGroups(db, a.rootId, groupsFor(a.rootId, a.childId), 'computed');
    await persistDiffGroups(db, b.rootId, groupsFor(b.rootId, b.childId), 'computed');
    await persistDiffGroups(db, a.rootId, [], 'computed');
    expect(await db.contentDiffGroupMember.count({ where: { rootContentId: b.rootId } })).toBe(5);
    expect(await db.contentDiffGroupMember.count({ where: { rootContentId: a.rootId } })).toBe(0);
  });
});
