// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { loadFamilyPages } from './loadFamilyPages';
import type { DiffFamily } from './resolveFamily';

// content / imageMeta を無条件 deleteMany するため専用 numbered DB（test164）
const testDbPath = path.resolve(__dirname, '../../../prisma/test164.db');
const db = createDb(`file:${testDbPath}`);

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

function familyOf(rootId: number, childId: number): DiffFamily {
  return {
    rootId,
    members: [
      {
        contentId: rootId,
        memberIndex: 0,
        contentTypeId: 'cg',
        path: null,
        maturityRatingId: null,
        updatedAt: new Date()
      },
      {
        contentId: childId,
        memberIndex: 1,
        contentTypeId: 'cg',
        path: null,
        maturityRatingId: null,
        updatedAt: new Date()
      }
    ]
  };
}

async function addPages(
  contentId: number,
  pages: { entryIndex: number; fileIndex?: number; hash?: string }[]
): Promise<void> {
  await db.imageMeta.createMany({
    data: pages.map((p) => ({
      contentId,
      fileIndex: p.fileIndex ?? 0,
      entryIndex: p.entryIndex,
      pHash64: p.hash ?? '4f4f4e4d4decbcb4',
      pHash256: (p.hash ?? '4f4f4e4d4decbcb4').repeat(4)
    }))
  });
}

describe('loadFamilyPages', () => {
  it('本体 2 ページ + 子 2 ページ → 4 件、本体が先で memberIndex が 0 / 1', async () => {
    const root = await db.content.create({ data: { title: 'root', contentTypeId: 'cg' } });
    const child = await db.content.create({ data: { title: 'child', contentTypeId: 'cg' } });
    await addPages(root.id, [{ entryIndex: 0 }, { entryIndex: 1 }]);
    await addPages(child.id, [{ entryIndex: 0 }, { entryIndex: 1 }]);

    const pages = await loadFamilyPages(db, familyOf(root.id, child.id));
    expect(pages).toHaveLength(4);
    expect(pages.map((p) => p.memberIndex)).toEqual([0, 0, 1, 1]);
    expect(pages.map((p) => p.contentId)).toEqual([root.id, root.id, child.id, child.id]);
  });

  it('同じメンバー内は entryIndex 昇順に並ぶ（挿入順が逆でも）', async () => {
    const root = await db.content.create({ data: { title: 'root', contentTypeId: 'cg' } });
    const child = await db.content.create({ data: { title: 'child', contentTypeId: 'cg' } });
    // わざと降順で挿入する
    await addPages(root.id, [{ entryIndex: 3 }, { entryIndex: 1 }, { entryIndex: 2 }]);

    const pages = await loadFamilyPages(db, familyOf(root.id, child.id));
    expect(pages.map((p) => p.entryIndex)).toEqual([1, 2, 3]);
  });

  it('ImageMeta の無いメンバー（音声の子など）は 0 件のまま他に影響しない', async () => {
    const root = await db.content.create({ data: { title: 'root', contentTypeId: 'cg' } });
    const child = await db.content.create({ data: { title: 'child-audio', contentTypeId: 'cg' } });
    await addPages(root.id, [{ entryIndex: 0 }]);
    // child には ImageMeta を作らない

    const pages = await loadFamilyPages(db, familyOf(root.id, child.id));
    expect(pages).toHaveLength(1);
    expect(pages[0].contentId).toBe(root.id);
  });

  it('家族外の作品の ImageMeta は混ざらない', async () => {
    const root = await db.content.create({ data: { title: 'root', contentTypeId: 'cg' } });
    const child = await db.content.create({ data: { title: 'child', contentTypeId: 'cg' } });
    const outsider = await db.content.create({ data: { title: 'outsider', contentTypeId: 'cg' } });
    await addPages(root.id, [{ entryIndex: 0 }]);
    await addPages(outsider.id, [{ entryIndex: 0 }, { entryIndex: 1 }]);

    const pages = await loadFamilyPages(db, familyOf(root.id, child.id));
    expect(pages).toHaveLength(1);
    expect(pages.every((p) => p.contentId !== outsider.id)).toBe(true);
  });

  it('空の pHash 行（PDF 由来）もそのまま返す', async () => {
    const root = await db.content.create({ data: { title: 'root', contentTypeId: 'cg' } });
    const child = await db.content.create({ data: { title: 'child', contentTypeId: 'cg' } });
    await db.imageMeta.create({
      data: { contentId: root.id, fileIndex: 0, entryIndex: 0, pHash64: '', pHash256: '' }
    });

    const pages = await loadFamilyPages(db, familyOf(root.id, child.id));
    expect(pages).toHaveLength(1);
    expect(pages[0].pHash64).toBe('');
    expect(pages[0].pHash256).toBe('');
  });
});
