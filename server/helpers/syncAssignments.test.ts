// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { syncCreators, syncTags, syncAnnotationTags } from './syncAssignments';

const makeCreatorDb = (overrides: Record<string, unknown> = {}) => ({
  contentCreatorAssignment: {
    deleteMany: vi.fn().mockResolvedValue({}),
    create: vi.fn().mockResolvedValue({})
  },
  // 名前の解決は本名 → 別名の順に引く（entityResolver.lookupCreatorIds）
  creator: {
    findMany: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue({ id: 99 })
  },
  creatorAlias: { findMany: vi.fn().mockResolvedValue([]) },
  creatorType: {
    findFirst: vi.fn().mockResolvedValue({ id: 'other' })
  },
  ...overrides
});

const makeTagDb = (overrides: Record<string, unknown> = {}) => ({
  contentTagAssignment: {
    deleteMany: vi.fn().mockResolvedValue({}),
    createMany: vi.fn().mockResolvedValue({})
  },
  contentAnnotationTag: {
    deleteMany: vi.fn().mockResolvedValue({}),
    createMany: vi.fn().mockResolvedValue({})
  },
  tagAlias: { findMany: vi.fn().mockResolvedValue([]) },
  tag: {
    findFirst: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockResolvedValue({ id: 88 })
  },
  ...overrides
});

describe('syncCreators', () => {
  it('空配列を渡すと既存アサインメントを削除して何も作らない', async () => {
    const db = makeCreatorDb();
    await syncCreators(1, [], db as never);
    expect(db.contentCreatorAssignment.deleteMany).toHaveBeenCalledWith({
      where: { contentId: 1 }
    });
    expect(db.contentCreatorAssignment.create).not.toHaveBeenCalled();
  });

  it('id 指定のクリエイターをアサインする', async () => {
    const db = makeCreatorDb();
    await syncCreators(1, [{ id: 5, roleId: 'author' }], db as never);
    expect(db.contentCreatorAssignment.create).toHaveBeenCalledWith({
      data: { contentId: 1, creatorId: 5, creatorTypeId: 'other' }
    });
  });

  it('name 指定の新規クリエイターを作成してアサインする', async () => {
    const db = makeCreatorDb();
    await syncCreators(1, [{ name: 'NewAuthor', roleId: 'author' }], db as never);
    expect(db.creator.create).toHaveBeenCalledWith({ data: { name: 'NewAuthor' } });
    expect(db.contentCreatorAssignment.create).toHaveBeenCalledWith({
      data: { contentId: 1, creatorId: 99, creatorTypeId: 'other' }
    });
  });

  it('roleId が無いクリエイターはアサインしない', async () => {
    const db = makeCreatorDb();
    await syncCreators(1, [{ id: 5 }], db as never);
    expect(db.contentCreatorAssignment.create).not.toHaveBeenCalled();
  });

  it('creatorId が解決できない場合はアサインしない', async () => {
    const db = makeCreatorDb();
    await syncCreators(1, [{ roleId: 'author' }], db as never);
    expect(db.contentCreatorAssignment.create).not.toHaveBeenCalled();
  });
});

describe('syncTags', () => {
  it('空配列を渡すと既存アサインメントを削除して何も作らない', async () => {
    const db = makeTagDb();
    await syncTags(1, [], db as never);
    expect(db.contentTagAssignment.deleteMany).toHaveBeenCalledWith({ where: { contentId: 1 } });
    expect(db.contentTagAssignment.createMany).not.toHaveBeenCalled();
  });

  it('id 指定のタグをアサインする', async () => {
    const db = makeTagDb();
    await syncTags(1, [{ id: 7 }], db as never);
    expect(db.contentTagAssignment.createMany).toHaveBeenCalledWith({
      data: [{ contentId: 1, tagId: 7 }]
    });
  });

  it('name 指定の新規タグを作成してアサインする', async () => {
    const db = makeTagDb();
    await syncTags(1, [{ name: 'new-tag' }], db as never);
    expect(db.tag.create).toHaveBeenCalledWith({ data: { title: 'new-tag' } });
    expect(db.contentTagAssignment.createMany).toHaveBeenCalledWith({
      data: [{ contentId: 1, tagId: 88 }]
    });
  });

  it('tagId が解決できない場合はアサインしない', async () => {
    const db = makeTagDb();
    await syncTags(1, [{}], db as never);
    expect(db.contentTagAssignment.createMany).not.toHaveBeenCalled();
  });

  it('分割された別名は 1 入力で複数タグをアサインする', async () => {
    const db = makeTagDb({
      tagAlias: { findMany: vi.fn().mockResolvedValue([{ tagId: 3 }, { tagId: 4 }]) }
    });
    await syncTags(1, [{ name: '佐藤太郎(制服)' }], db as never);
    expect(db.contentTagAssignment.createMany).toHaveBeenCalledWith({
      data: [
        { contentId: 1, tagId: 3 },
        { contentId: 1, tagId: 4 }
      ]
    });
  });

  it('入力同士で ID が重複しても 1 行だけ作る', async () => {
    // PK は (content_id, tag_id)。SQLite は createMany の skipDuplicates を持たないため
    // 重複を残すと保存が落ちる
    const db = makeTagDb({ tagAlias: { findMany: vi.fn().mockResolvedValue([{ tagId: 3 }]) } });
    await syncTags(1, [{ name: '旧名A' }, { name: '旧名B' }], db as never);
    expect(db.contentTagAssignment.createMany).toHaveBeenCalledWith({
      data: [{ contentId: 1, tagId: 3 }]
    });
  });
});

describe('syncAnnotationTags', () => {
  it('空配列を渡すと既存アサインメントを削除して何も作らない', async () => {
    const db = makeTagDb();
    await syncAnnotationTags(9, [], db as never);
    expect(db.contentAnnotationTag.deleteMany).toHaveBeenCalledWith({
      where: { annotationId: 9 }
    });
    expect(db.contentAnnotationTag.createMany).not.toHaveBeenCalled();
  });

  it('分割された別名は 1 入力で複数タグをアサインする', async () => {
    const db = makeTagDb({
      tagAlias: { findMany: vi.fn().mockResolvedValue([{ tagId: 3 }, { tagId: 4 }]) }
    });
    await syncAnnotationTags(9, [{ name: '佐藤太郎(制服)' }], db as never);
    expect(db.contentAnnotationTag.createMany).toHaveBeenCalledWith({
      data: [
        { annotationId: 9, tagId: 3 },
        { annotationId: 9, tagId: 4 }
      ]
    });
  });
});
