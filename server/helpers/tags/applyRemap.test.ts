// @vitest-environment node
/**
 * タグの統合・分割の写像適用（applyRemapOp / purgeLiveTagRedirects）と
 * 件数の下見（previewRemapOp）。
 *
 * content / tag / contentTagAssignment / tagAlias / tagRedirect / tagRelation /
 * contentAnnotation を `deleteMany` するため共有 `prisma/test.db` は使えない（並列衝突する）。
 * 専用 numbered DB は **test69**（test2〜68 が使用済みで、`docs/test_inventory.md` の
 * 「次は test69」に従って採番した）。preview 側も同じ DB を触るので、
 * 1ファイルで test69 を占有するために同居させている（別ファイルに分けると並列で衝突する）。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { applyRemapOp, purgeLiveTagRedirects } from './applyRemap';
import { previewRemapOp } from './previewRemap';
import type { FoldedOp } from './remapPlan';

const testDbPath = path.resolve(__dirname, '../../../prisma/test69.db');
const db = createDb(`file:${testDbPath}`);

async function cleanup() {
  await db.contentAnnotationTag.deleteMany();
  await db.contentAnnotation.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.tagAlias.deleteMany();
  await db.tagRedirect.deleteMany();
  await db.tagRelation.deleteMany();
  await db.content.deleteMany();
  // primaryParent の自己参照があるため、参照を外してから削除する
  await db.tag.updateMany({ data: { primaryParentId: null } });
  await db.tag.deleteMany();
}

beforeEach(cleanup);
afterAll(async () => {
  await cleanup();
  await db.$disconnect();
});

function folded(partial: Partial<FoldedOp> & Pick<FoldedOp, 'fromTagId' | 'toTagIds'>): FoldedOp {
  return {
    fromTitle: '元タグ',
    primaryToTagId: partial.toTagIds[0],
    keepAlias: false,
    extraAliases: [],
    ...partial
  };
}

const apply = (op: FoldedOp) => db.$transaction((tx) => applyRemapOp(op, tx));

const createTag = (title: string, extra: { primaryParentId?: number; categoryId?: number } = {}) =>
  db.tag.create({ data: { title, ...extra } });

async function createContent(title: string) {
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  return db.content.create({ data: { title, contentTypeId: 'manga' } });
}

const tagIdsOf = async (contentId: number) =>
  (await db.contentTagAssignment.findMany({ where: { contentId }, orderBy: { tagId: 'asc' } })).map(
    (a) => a.tagId
  );

describe('applyRemapOp（作品への付与）', () => {
  it('統合（N=1）では付与が引き継ぎ先へ移り、元タグの付与は消える', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    const content = await createContent('作品');
    await db.contentTagAssignment.create({ data: { contentId: content.id, tagId: from.id } });

    const result = await apply(folded({ fromTagId: from.id, toTagIds: [to.id] }));

    expect(await tagIdsOf(content.id)).toEqual([to.id]);
    expect(result.movedAssignments).toBe(1);
    expect(result.mergedAssignments).toBe(0);
  });

  it('分割（N=2）では両方の引き継ぎ先へ複製される', async () => {
    const from = await createTag('佐藤太郎(制服)');
    const person = await createTag('佐藤太郎');
    const outfit = await createTag('制服');
    const content = await createContent('作品');
    await db.contentTagAssignment.create({ data: { contentId: content.id, tagId: from.id } });

    const result = await apply(folded({ fromTagId: from.id, toTagIds: [person.id, outfit.id] }));

    expect(await tagIdsOf(content.id)).toEqual([person.id, outfit.id].sort((a, b) => a - b));
    expect(result.movedAssignments).toBe(2);
  });

  // ユーザーが「作品が減った」と誤解しないよう、捨てた重複を merged として数える
  it('既に引き継ぎ先が付いている作品では重複を作らず merged に数える', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    const both = await createContent('両方付き');
    const onlyFrom = await createContent('旧だけ');
    await db.contentTagAssignment.createMany({
      data: [
        { contentId: both.id, tagId: from.id },
        { contentId: both.id, tagId: to.id },
        { contentId: onlyFrom.id, tagId: from.id }
      ]
    });

    const result = await apply(folded({ fromTagId: from.id, toTagIds: [to.id] }));

    expect(await tagIdsOf(both.id)).toEqual([to.id]);
    expect(await tagIdsOf(onlyFrom.id)).toEqual([to.id]);
    expect(result.movedAssignments).toBe(1);
    expect(result.mergedAssignments).toBe(1);
  });

  it('ページ注釈への付与も一緒に移る', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    const content = await createContent('作品');
    const annotation = await db.contentAnnotation.create({
      data: { contentId: content.id, fileIndex: 0, entryIndex: 3 }
    });
    await db.contentAnnotationTag.create({
      data: { annotationId: annotation.id, tagId: from.id }
    });

    const result = await apply(folded({ fromTagId: from.id, toTagIds: [to.id] }));

    const tags = await db.contentAnnotationTag.findMany({
      where: { annotationId: annotation.id }
    });
    expect(tags.map((t) => t.tagId)).toEqual([to.id]);
    expect(result.movedAnnotations).toBe(1);
  });
});

describe('applyRemapOp（階層の引き継ぎ）', () => {
  it('元タグの子は主たる引き継ぎ先へ付け替わる', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    const child = await createTag('子', { primaryParentId: from.id });

    await apply(folded({ fromTagId: from.id, toTagIds: [to.id] }));

    const moved = await db.tag.findUnique({ where: { id: child.id } });
    expect(moved?.primaryParentId).toBe(to.id);
  });

  // UPDATE OR IGNORE が @@unique([title, primary_parent_id]) 衝突を吸収し、
  // 移せなかった子は元タグ削除時の SetNull でトップレベルへ落ちる
  it('引き継ぎ先に同名の子が既にいる場合、移せなかった子はトップレベルへ落ちる', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    const conflicting = await createTag('同名', { primaryParentId: from.id });
    await createTag('同名', { primaryParentId: to.id });

    await apply(folded({ fromTagId: from.id, toTagIds: [to.id] }));

    const left = await db.tag.findUnique({ where: { id: conflicting.id } });
    expect(left?.primaryParentId).toBeNull();
  });

  it('引き継ぎ先が元タグの子孫なら子の付け替えをスキップする（親子が輪にならない）', async () => {
    const from = await createTag('親');
    const to = await createTag('子', { primaryParentId: from.id });
    const grandChild = await createTag('孫', { primaryParentId: from.id });

    await apply(folded({ fromTagId: from.id, toTagIds: [to.id] }));

    // 付け替えていれば孫の親は to になるが、それは to 自身の祖先を巻き込むためスキップする
    const left = await db.tag.findUnique({ where: { id: grandChild.id } });
    expect(left?.primaryParentId).toBeNull();
    expect((await db.tag.findUnique({ where: { id: to.id } }))?.primaryParentId).toBeNull();
  });

  it('引き継ぎ先が親を持たないときだけ元タグの親を引き継ぐ', async () => {
    const parent = await createTag('親');
    const from = await createTag('旧', { primaryParentId: parent.id });
    const to = await createTag('新');

    await apply(folded({ fromTagId: from.id, toTagIds: [to.id] }));

    expect((await db.tag.findUnique({ where: { id: to.id } }))?.primaryParentId).toBe(parent.id);
  });

  it('引き継ぎ先が既に親を持つならその階層を壊さない', async () => {
    const fromParent = await createTag('旧親');
    const toParent = await createTag('新親');
    const from = await createTag('旧', { primaryParentId: fromParent.id });
    const to = await createTag('新', { primaryParentId: toParent.id });

    await apply(folded({ fromTagId: from.id, toTagIds: [to.id] }));

    expect((await db.tag.findUnique({ where: { id: to.id } }))?.primaryParentId).toBe(toParent.id);
  });

  it('tag_relations の親子を引き継ぎ、自己ループ (P,P) は作らない', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    const relParent = await createTag('関連親');
    const relChild = await createTag('関連子');
    await db.tagRelation.createMany({
      data: [
        { parentId: relParent.id, childId: from.id },
        { parentId: from.id, childId: relChild.id },
        // 元タグと引き継ぎ先が既に親子だと、素直に写すと (P,P) の自己ループになる
        { parentId: to.id, childId: from.id }
      ]
    });

    await apply(folded({ fromTagId: from.id, toTagIds: [to.id] }));

    const relations = await db.tagRelation.findMany();
    expect(relations).toEqual(
      expect.arrayContaining([
        { parentId: relParent.id, childId: to.id },
        { parentId: to.id, childId: relChild.id }
      ])
    );
    expect(relations.some((r) => r.parentId === r.childId)).toBe(false);
  });

  it('カテゴリは引き継がない（引き継ぎ先のカテゴリを尊重する）', async () => {
    const fromCategory = await db.tagCategory.create({ data: { name: `旧カテゴリ${Date.now()}` } });
    const toCategory = await db.tagCategory.create({ data: { name: `新カテゴリ${Date.now()}` } });
    try {
      const from = await createTag('旧', { categoryId: fromCategory.id });
      const to = await createTag('新', { categoryId: toCategory.id });

      await apply(folded({ fromTagId: from.id, toTagIds: [to.id] }));

      expect((await db.tag.findUnique({ where: { id: to.id } }))?.categoryId).toBe(toCategory.id);
    } finally {
      await db.tag.updateMany({ data: { categoryId: null } });
      await db.tagCategory.deleteMany({ where: { id: { in: [fromCategory.id, toCategory.id] } } });
    }
  });
});

describe('applyRemapOp（別名とリダイレクト）', () => {
  // TagAlias.tagId は onDelete: Cascade。元タグを先に消すと過去の別名が黙って道連れになり、
  // 「旧名 → 新タグ」の連鎖が切れる。repoint を必ず削除より前に終える
  it('元タグに付いていた既存の別名は削除に巻き込まれず引き継ぎ先へ付け替わる', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    await db.tagAlias.create({ data: { name: '大昔の名前', tagId: from.id } });

    await apply(folded({ fromTagId: from.id, toTagIds: [to.id] }));

    const aliases = await db.tagAlias.findMany({ where: { name: '大昔の名前' } });
    expect(aliases.map((a) => a.tagId)).toEqual([to.id]);
  });

  it('生 SQL で入った別名の name_key がひらがなに畳まれている（付け替え・元タグ名・明示指定）', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    await db.tagAlias.create({ data: { name: 'カタカナ別名', tagId: from.id } });

    await apply(
      folded({
        fromTagId: from.id,
        toTagIds: [to.id],
        fromTitle: 'ゲーム',
        keepAlias: true,
        extraAliases: ['アイウ']
      })
    );

    const rows = await db.$queryRaw<{ name: string; name_key: string | null }[]>`
      SELECT name, name_key FROM tag_aliases WHERE tag_id = ${to.id} ORDER BY name`;
    expect(Object.fromEntries(rows.map((r) => [r.name, r.name_key]))).toEqual({
      カタカナ別名: 'かたかな別名',
      ゲーム: 'げーむ',
      アイウ: 'あいう'
    });
  });

  it('分割では、既存の別名を主たる引き継ぎ先だけへ引き継ぐ（衣装などに関係の無い名前を付けない）', async () => {
    const from = await createTag('旧');
    const costume = await createTag('衣装');
    const character = await createTag('キャラ');
    await db.tagAlias.create({ data: { name: '大昔の名前', tagId: from.id } });

    await apply(
      folded({
        fromTagId: from.id,
        toTagIds: [costume.id, character.id],
        primaryToTagId: character.id
      })
    );

    const aliases = await db.tagAlias.findMany({ where: { name: '大昔の名前' } });
    expect(aliases.map((x) => x.tagId)).toEqual([character.id]);
  });

  // TagRedirect.toTagId も Cascade。保存済みフィルタ条件の引き継ぎ先が消えると
  // 「死んだ id のまま」に戻ってしまう
  it('元タグを引き継ぎ先にしていた既存リダイレクトも付け替わる', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    await db.tagRedirect.create({
      data: { fromTagId: 9001, fromTitle: 'さらに昔のタグ', toTagId: from.id }
    });

    await apply(folded({ fromTagId: from.id, toTagIds: [to.id] }));

    const redirects = await db.tagRedirect.findMany({ where: { fromTagId: 9001 } });
    expect(redirects.map((r) => r.toTagId)).toEqual([to.id]);
  });

  it('keepAlias を立てると元タグ名が各引き継ぎ先の別名になる', async () => {
    const from = await createTag('旧');
    const a = await createTag('新A');
    const b = await createTag('新B');

    await apply(
      folded({ fromTagId: from.id, toTagIds: [a.id, b.id], fromTitle: '旧', keepAlias: true })
    );

    const aliases = await db.tagAlias.findMany({ where: { name: '旧' } });
    expect(aliases).toHaveLength(2);
  });

  it('keepAlias を落とすと元タグ名の別名は作らない', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');

    await apply(
      folded({ fromTagId: from.id, toTagIds: [to.id], fromTitle: '旧', keepAlias: false })
    );

    expect(await db.tagAlias.findMany({ where: { name: '旧' } })).toHaveLength(0);
  });

  it('extraAliases は NFC 正規化して各引き継ぎ先へ登録する', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    const nfd = 'バラード'.normalize('NFD');
    expect(nfd).not.toBe(nfd.normalize('NFC')); // 前提: 本当に NFD であること

    await apply(folded({ fromTagId: from.id, toTagIds: [to.id], extraAliases: [` ${nfd} `] }));

    const aliases = await db.tagAlias.findMany({ where: { tagId: to.id } });
    expect(aliases.map((a) => a.name)).toEqual([nfd.normalize('NFC')]);
  });

  it('元タグ id → 各引き継ぎ先のリダイレクトを作る（保存済みフィルタ条件のため）', async () => {
    const from = await createTag('旧');
    const a = await createTag('新A');
    const b = await createTag('新B');

    await apply(folded({ fromTagId: from.id, toTagIds: [a.id, b.id], fromTitle: '旧' }));

    const redirects = await db.tagRedirect.findMany({ where: { fromTagId: from.id } });
    expect(redirects).toHaveLength(2);
    expect(redirects.every((r) => r.fromTitle === '旧')).toBe(true);
  });

  it('元タグは削除される', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');

    await apply(folded({ fromTagId: from.id, toTagIds: [to.id] }));

    expect(await db.tag.findUnique({ where: { id: from.id } })).toBeNull();
  });
});

describe('purgeLiveTagRedirects', () => {
  it('生きているタグを from とするリダイレクト行だけを消す', async () => {
    const live = await createTag('生存');
    const to = await createTag('先');
    // repoint の結果として生まれる無意味な行（from が生きている）
    await db.tagRedirect.create({
      data: { fromTagId: live.id, fromTitle: '生存', toTagId: to.id }
    });
    // 正当な行（from は既に消えたタグ）
    await db.tagRedirect.create({ data: { fromTagId: 9002, fromTitle: '消えた', toTagId: to.id } });

    await db.$transaction((tx) => purgeLiveTagRedirects(tx));

    const rows = await db.tagRedirect.findMany();
    expect(rows.map((r) => r.fromTagId)).toEqual([9002]);
  });
});

describe('previewRemapOp', () => {
  it('引き継ぎ先ごとに moved / merged を返す', async () => {
    const from = await createTag('旧');
    const a = await createTag('新A');
    const b = await createTag('新B');
    const both = await createContent('両方付き');
    const onlyFrom = await createContent('旧だけ');
    await db.contentTagAssignment.createMany({
      data: [
        { contentId: both.id, tagId: from.id },
        { contentId: both.id, tagId: a.id },
        { contentId: onlyFrom.id, tagId: from.id }
      ]
    });

    const preview = await previewRemapOp(
      folded({ fromTagId: from.id, toTagIds: [a.id, b.id] }),
      db
    );

    expect(preview.assignmentCount).toBe(2);
    expect(preview.targets).toEqual([
      { toTagId: a.id, moved: 1, merged: 1, annotationMoved: 0, annotationMerged: 0 },
      { toTagId: b.id, moved: 2, merged: 0, annotationMoved: 0, annotationMerged: 0 }
    ]);
    expect(preview.totalMoved).toBe(3);
    expect(preview.totalMerged).toBe(1);
  });

  // COUNT(*) は better-sqlite3 経由で bigint として返る。res.json は BigInt を直列化できず 500 になる
  it('件数は bigint ではなく number で返す', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    const content = await createContent('作品');
    await db.contentTagAssignment.create({ data: { contentId: content.id, tagId: from.id } });

    const preview = await previewRemapOp(folded({ fromTagId: from.id, toTagIds: [to.id] }), db);

    expect(typeof preview.assignmentCount).toBe('number');
    expect(typeof preview.targets[0].moved).toBe('number');
    expect(typeof preview.targets[0].merged).toBe('number');
  });

  it('ページ注釈の付与も数える', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    const content = await createContent('作品');
    const annotation = await db.contentAnnotation.create({
      data: { contentId: content.id, fileIndex: 0, entryIndex: 1 }
    });
    await db.contentAnnotationTag.createMany({
      data: [
        { annotationId: annotation.id, tagId: from.id },
        { annotationId: annotation.id, tagId: to.id }
      ]
    });

    const preview = await previewRemapOp(folded({ fromTagId: from.id, toTagIds: [to.id] }), db);

    expect(preview.annotationCount).toBe(1);
    expect(preview.targets[0].annotationMerged).toBe(1);
    expect(preview.targets[0].annotationMoved).toBe(0);
  });

  it('下見なので DB を書き換えない', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    const content = await createContent('作品');
    await db.contentTagAssignment.create({ data: { contentId: content.id, tagId: from.id } });

    await previewRemapOp(folded({ fromTagId: from.id, toTagIds: [to.id] }), db);

    expect(await tagIdsOf(content.id)).toEqual([from.id]);
    expect(await db.tag.findUnique({ where: { id: from.id } })).not.toBeNull();
  });
});
