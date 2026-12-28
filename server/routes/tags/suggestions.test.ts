// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { createTagsSuggestionsRouter } from './suggestions';
import { stubAuth } from '../../test/stubAuth';

// tag を deleteMany するため専用 numbered DB を使う（共有 test.db だと並列衝突する）
const testDbPath = path.resolve(__dirname, '../../../prisma/test71.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createTagsSuggestionsRouter(db));

type Suggestion = { id: number; name: string; matchedAlias?: string; usageCount: number };

const getSuggestions = async (query: string): Promise<Suggestion[]> => {
  const res = await request(app).get(`/api/tag-suggestions?${query}`);
  expect(res.status).toBe(200);
  return res.body;
};

async function cleanup() {
  await db.tagAlias.deleteMany();
  await db.contentTagAssignment.deleteMany();
  // primaryParent 自己参照があるため2段階削除
  await db.tag.updateMany({ data: { primaryParentId: null } });
  await db.tag.deleteMany();
  await db.tagCategory.deleteMany();
}

beforeEach(cleanup);
afterEach(cleanup);

describe('GET /api/tag-suggestions - 別名', () => {
  it('別名の部分一致でヒットしたタグを候補に含め、matchedAlias を返す', async () => {
    // タイトルには「太郎」を含まないタグ。別名だけがヒット経路になる
    const taro = await db.tag.create({ data: { title: 'サトウタロウ' } });
    await db.tagAlias.create({ data: { name: '佐藤太郎', tagId: taro.id } });

    const items = await getSuggestions(`q=${encodeURIComponent('太郎')}`);
    const hit = items.find((t) => t.id === taro.id);
    expect(hit).toBeDefined();
    expect(hit!.name).toBe('サトウタロウ');
    expect(hit!.matchedAlias).toBe('佐藤太郎');
  });

  it('1 つの表記が複数タグに分割されている場合は候補を N 件返す', async () => {
    const taro = await db.tag.create({ data: { title: '佐藤太郎' } });
    const uniform = await db.tag.create({ data: { title: '制服' } });
    await db.tagAlias.createMany({
      data: [
        { name: '佐藤太郎(制服)', tagId: taro.id },
        { name: '佐藤太郎(制服)', tagId: uniform.id }
      ]
    });

    // タグ本体のタイトルには含まれない断片で引く（別名経由だけがヒットする条件）
    const items = await getSuggestions(`q=${encodeURIComponent('太郎(制')}`);
    expect(items.map((t) => t.id).sort()).toEqual([taro.id, uniform.id].sort());
    for (const item of items) expect(item.matchedAlias).toBe('佐藤太郎(制服)');
  });

  it('タイトル直接一致の候補には matchedAlias を付けない', async () => {
    const tag = await db.tag.create({ data: { title: 'アクション' } });
    const items = await getSuggestions(`q=${encodeURIComponent('アクション')}`);
    expect(items.find((t) => t.id === tag.id)?.matchedAlias).toBeUndefined();
  });

  it('タイトルと別名の両方がヒットしても候補は 1 件にまとめる', async () => {
    const tag = await db.tag.create({ data: { title: '恋愛' } });
    await db.tagAlias.create({ data: { name: '恋愛もの', tagId: tag.id } });

    const items = await getSuggestions(`q=${encodeURIComponent('恋愛')}`);
    expect(items.filter((t) => t.id === tag.id)).toHaveLength(1);
  });

  it('currentTags に含まれるタグは別名経由でも除外する', async () => {
    const taro = await db.tag.create({ data: { title: '佐藤太郎' } });
    await db.tagAlias.create({ data: { name: '太郎くん', tagId: taro.id } });

    const items = await getSuggestions(
      `q=${encodeURIComponent('太郎')}&tags=${encodeURIComponent('佐藤太郎')}`
    );
    expect(items.map((t) => t.id)).not.toContain(taro.id);
  });

  it('categoryId の絞り込みは別名経由の候補にも効く', async () => {
    const category = await db.tagCategory.create({ data: { name: '人物' } });
    const inCategory = await db.tag.create({
      data: { title: '佐藤太郎', categoryId: category.id }
    });
    const outOfCategory = await db.tag.create({ data: { title: '鈴木太郎', categoryId: null } });
    await db.tagAlias.createMany({
      data: [
        { name: 'たろう1', tagId: inCategory.id },
        { name: 'たろう2', tagId: outOfCategory.id }
      ]
    });

    const items = await getSuggestions(
      `q=${encodeURIComponent('たろう')}&categoryId=${category.id}`
    );
    expect(items.map((t) => t.id)).toEqual([inCategory.id]);
  });

  it('NFD クエリでも NFC 保存の別名にマッチする', async () => {
    const nfc = 'バラード'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc); // 前提: クエリが本当に NFD であること

    const tag = await db.tag.create({ data: { title: '楽曲' } });
    await db.tagAlias.create({ data: { name: nfc, tagId: tag.id } });

    const items = await getSuggestions(`q=${encodeURIComponent(nfd)}`);
    expect(items.find((t) => t.id === tag.id)?.matchedAlias).toBe(nfc);
  });

  it('空クエリでは別名を混ぜず、従来どおり利用数順のタグだけを返す', async () => {
    const tag = await db.tag.create({ data: { title: '佐藤太郎' } });
    await db.tagAlias.create({ data: { name: '太郎くん', tagId: tag.id } });

    const items = await getSuggestions('');
    expect(items.map((t) => t.id)).toEqual([tag.id]);
    expect(items[0].matchedAlias).toBeUndefined();
  });
});

describe('GET /api/tag-suggestions - かなの揺れ', () => {
  it('ひらがなのクエリでカタカナのタグが当たる', async () => {
    const tag = await db.tag.create({ data: { title: 'アクション' } });
    const items = await getSuggestions(`q=${encodeURIComponent('あくしょん')}`);
    expect(items.map((t) => t.id)).toEqual([tag.id]);
    expect(items[0].matchedAlias).toBeUndefined();
  });

  it('カタカナのクエリで、ひらがなの別名経由のタグが当たり matchedAlias が付く', async () => {
    const tag = await db.tag.create({ data: { title: 'Hero' } });
    await db.tagAlias.create({ data: { name: 'ひーろー', tagId: tag.id } });
    const items = await getSuggestions(`q=${encodeURIComponent('ヒーロー')}`);
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe(tag.id);
    expect(items[0].matchedAlias).toBe('ひーろー');
  });

  it('直接一致を別名一致より先に並べる', async () => {
    const aliasOnly = await db.tag.create({ data: { title: 'Z' } });
    await db.tagAlias.create({ data: { name: 'ねこ', tagId: aliasOnly.id } });
    const direct = await db.tag.create({ data: { title: 'ネコ科' } });
    const items = await getSuggestions(`q=${encodeURIComponent('ねこ')}`);
    expect(items.map((t) => t.id)).toEqual([direct.id, aliasOnly.id]);
  });

  it('除外（tags）とカテゴリの絞り込みがかなの揺れ越しにも効く', async () => {
    const cat = await db.tagCategory.create({ data: { name: 'c71' } });
    const a = await db.tag.create({ data: { title: 'カレー', categoryId: cat.id } });
    await db.tag.create({ data: { title: 'カレー味' } });
    const q = encodeURIComponent('かれー');
    expect((await getSuggestions(`q=${q}&categoryId=${cat.id}`)).map((t) => t.id)).toEqual([a.id]);
    expect(await getSuggestions(`q=${q}&tags=${encodeURIComponent('カレー,カレー味')}`)).toEqual(
      []
    );
  });
});
