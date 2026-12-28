// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../helpers/prismaClient';
import os from 'os';
import fs from 'fs';
import path from 'path';
import { createTagsRouter } from './tags';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';

// contentTagAssignment / tagAlias / tagRelation / tag を丸ごと `deleteMany` するため
// 専用 numbered DB を使う（共有 test.db だと他ファイルのタグ行を消して並列衝突する）
const testDbPath = path.resolve(__dirname, '../../prisma/test76.db');
const db = createDb(`file:${testDbPath}`);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-tags-'));

const app = express();
app.use(express.json());
// search-suggestions が requireScope(req) を呼ぶため認証コンテキストを載せる
app.use(stubAuth());
app.use('/api', createTagsRouter(db, dataDir));
// 本番と同じ error body（{ error: メッセージ }）を得るため。
// 未登録だと Express 既定のハンドラが status だけ拾い、メッセージを検証できない
app.use(errorHandler);

async function cleanupTags() {
  await db.contentTagAssignment.deleteMany();
  // TagAlias は Cascade でタグと一緒に消えるが、別名だけが残った状態を
  // 次のテストへ持ち込まないよう明示的に落とす（不変条件の 409 が誤発火する）
  await db.tagAlias.deleteMany();
  await db.tagRelation.deleteMany();
  // primaryParent 自己参照があるため2段階削除
  await db.tag.updateMany({ data: { primaryParentId: null } });
  await db.tag.deleteMany();
}

beforeEach(cleanupTags);
afterEach(cleanupTags);

describe('GET /api/search-suggestions', () => {
  // content は同一ファイル内の他 describe と無関係なので、作った分だけ id 指定で個別削除する
  const createdIds: number[] = [];
  const uniq = `sugg${Date.now()}${Math.floor(Math.random() * 10000)}`;

  const createContent = async (data: {
    title: string;
    thumbnailPath?: string | null;
    deletedAt?: Date | null;
  }) => {
    // contentType は必須リレーションのため upsert で存在を保証（マスタが空の専用 DB でも冪等）
    await db.contentType.upsert({
      where: { id: 'manga' },
      create: { id: 'manga', name: '漫画' },
      update: {}
    });
    const c = await db.content.create({
      data: {
        title: data.title,
        contentTypeId: 'manga',
        thumbnailPath: data.thumbnailPath ?? null,
        deletedAt: data.deletedAt ?? null
      }
    });
    createdIds.push(c.id);
    return c;
  };

  afterEach(async () => {
    for (const id of createdIds.splice(0)) {
      await db.content.delete({ where: { id } }).catch(() => {});
    }
  });

  it('contents は thumbnailUrl（/api/media/<id>/thumbnail）を返し、生の thumbnailPath を公開しない', async () => {
    const withThumb = await createContent({
      title: `${uniq}-サムネあり`,
      thumbnailPath: 'contents/purchase/1/2/.meta/thumbnail.webp'
    });
    await createContent({ title: `${uniq}-サムネなし` });

    const res = await request(app).get(`/api/search-suggestions?q=${encodeURIComponent(uniq)}`);
    expect(res.status).toBe(200);
    const items = res.body.contents as { id: number; thumbnailUrl: string | null }[];
    const a = items.find((c) => c.id === withThumb.id);
    expect(a?.thumbnailUrl).toBe(`/api/media/${withThumb.id}/thumbnail`);
    const b = items.find((c) => c.id !== withThumb.id);
    expect(b?.thumbnailUrl).toBeNull();
    for (const c of items) expect(c).not.toHaveProperty('thumbnailPath');
  });

  it('contents は種別プレースホルダー表示用に contentTypeId を返す', async () => {
    const content = await createContent({ title: `${uniq}-種別確認` });
    const res = await request(app).get(`/api/search-suggestions?q=${encodeURIComponent(uniq)}`);
    const items = res.body.contents as { id: number; contentTypeId: string }[];
    const item = items.find((c) => c.id === content.id);
    expect(item?.contentTypeId).toBe('manga');
  });

  it('削除済み（deletedAt あり）のコンテンツは候補に含めない', async () => {
    await createContent({ title: `${uniq}-生存中` });
    const deleted = await createContent({ title: `${uniq}-削除済み`, deletedAt: new Date() });

    const res = await request(app).get(`/api/search-suggestions?q=${encodeURIComponent(uniq)}`);
    const ids = (res.body.contents as { id: number }[]).map((c) => c.id);
    expect(ids).not.toContain(deleted.id);
    expect(ids.length).toBe(1);
  });

  it('シリーズ候補を series として返す（title は name に読み替え）', async () => {
    // 一覧の共通部品（src/components/people/）が name を期待するため
    const series = await db.series.create({ data: { title: `${uniq}シリーズ` } });
    try {
      const res = await request(app).get(`/api/search-suggestions?q=${encodeURIComponent(uniq)}`);
      const item = (res.body.series as { id: number; name: string }[]).find(
        (s) => s.id === series.id
      );
      expect(item?.name).toBe(`${uniq}シリーズ`);
    } finally {
      await db.series.delete({ where: { id: series.id } }).catch(() => {});
    }
  });

  // 統合・改名で消えた旧名（別名）でもヘッダー検索から辿れるようにする。
  // 別名で当たった行だけ matchedAlias を返し、UI が「（旧: ○○）」と補足する
  it('クリエイター・出版社・シリーズは別名でも当たり、別名で当たった行だけ matchedAlias を返す', async () => {
    const creator = await db.creator.create({
      data: { name: `本名${Date.now()}`, aliases: { create: [{ name: `${uniq}旧名義` }] } }
    });
    const publisher = await db.publisher.create({
      data: { name: `出版社${Date.now()}`, aliases: { create: [{ name: `${uniq}旧出版社` }] } }
    });
    const series = await db.series.create({
      data: { title: `シリーズ${Date.now()}`, aliases: { create: [{ name: `${uniq}旧シリーズ` }] } }
    });
    try {
      const res = await request(app).get(`/api/search-suggestions?q=${encodeURIComponent(uniq)}`);
      const byId = <T extends { id: number }>(list: T[], id: number) =>
        list.find((x) => x.id === id);
      expect(byId(res.body.creators, creator.id)).toMatchObject({ matchedAlias: `${uniq}旧名義` });
      expect(byId(res.body.publishers, publisher.id)).toMatchObject({
        matchedAlias: `${uniq}旧出版社`
      });
      expect(byId(res.body.series, series.id)).toMatchObject({ matchedAlias: `${uniq}旧シリーズ` });

      // 本名で当たった行には matchedAlias を付けない（別名の配列も公開しない）
      const byName = await request(app).get(
        `/api/search-suggestions?q=${encodeURIComponent(creator.name)}`
      );
      const hit = byId(byName.body.creators, creator.id);
      expect(hit).toBeDefined();
      expect(hit).not.toHaveProperty('matchedAlias');
      expect(hit).not.toHaveProperty('aliases');
    } finally {
      await db.creator.delete({ where: { id: creator.id } }).catch(() => {});
      await db.publisher.delete({ where: { id: publisher.id } }).catch(() => {});
      await db.series.delete({ where: { id: series.id } }).catch(() => {});
    }
  });

  // 読み（nameReading）でも当てる。読みだけで当たった行は「旧名」ではないので matchedAlias を付けない
  it('パブリッシャーは読みでも当たり、読みで当たった行には matchedAlias を付けない', async () => {
    const readingOnly = await db.publisher.create({
      data: { name: `出版A${Date.now()}`, nameReading: `${uniq}ヨミダケ` }
    });
    const both = await db.publisher.create({
      data: {
        name: `出版B${Date.now()}`,
        nameReading: `${uniq}リョウホウ`,
        aliases: { create: [{ name: `${uniq}リョウホウ旧` }] }
      }
    });
    try {
      const get = async (q: string) =>
        (await request(app).get(`/api/search-suggestions?q=${encodeURIComponent(q)}`)).body
          .publishers as Record<string, unknown>[];
      const a = (await get(`${uniq}よみだけ`)).find((x) => x.id === readingOnly.id);
      expect(a).toBeDefined();
      expect(a).not.toHaveProperty('matchedAlias');
      expect(a).not.toHaveProperty('nameReading');
      expect(a).not.toHaveProperty('nameReadingKey');

      const b = (await get(`${uniq}りょうほう`)).find((x) => x.id === both.id);
      expect(b).toBeDefined();
      expect(b).not.toHaveProperty('matchedAlias');
      expect(b).not.toHaveProperty('nameReading');
    } finally {
      await db.publisher.delete({ where: { id: readingOnly.id } }).catch(() => {});
      await db.publisher.delete({ where: { id: both.id } }).catch(() => {});
    }
  });

  it('空クエリでは series も空配列を返す', async () => {
    const res = await request(app).get('/api/search-suggestions?q=');
    expect(res.body.series).toEqual([]);
  });

  it('NFD（結合文字の濁点）クエリでも NFC 保存タイトルにマッチする', async () => {
    const nfcWord = `${uniq}バラード`.normalize('NFC');
    const created = await createContent({ title: nfcWord });
    const nfdQuery = nfcWord.normalize('NFD');
    expect(nfdQuery).not.toBe(nfcWord); // 前提: クエリが本当に NFD であること

    const res = await request(app).get(`/api/search-suggestions?q=${encodeURIComponent(nfdQuery)}`);
    const ids = (res.body.contents as { id: number }[]).map((c) => c.id);
    expect(ids).toContain(created.id);
  });

  // 照合キー（かな畳み込み）で当てるため、ひらがな入力でカタカナ表記が出る
  it('ひらがなの入力でカタカナの作品・出版社・シリーズ・クリエイターが当たる', async () => {
    const content = await createContent({ title: `${uniq}ラーメン` });
    const creator = await db.creator.create({ data: { name: `${uniq}タナカ` } });
    const publisher = await db.publisher.create({ data: { name: `${uniq}ショウガクカン` } });
    const series = await db.series.create({ data: { title: `${uniq}シリーズ` } });
    try {
      const q = `${uniq}ラーメン`.replace('ラーメン', 'らーめん');
      const res = await request(app).get(`/api/search-suggestions?q=${encodeURIComponent(q)}`);
      expect((res.body.contents as { id: number }[]).map((c) => c.id)).toContain(content.id);

      const kana = async (word: string) =>
        (await request(app).get(`/api/search-suggestions?q=${encodeURIComponent(word)}`)).body;
      const c = await kana(`${uniq}たなか`);
      expect((c.creators as { id: number }[]).map((x) => x.id)).toContain(creator.id);
      const p = await kana(`${uniq}しょうがくかん`);
      expect((p.publishers as { id: number }[]).map((x) => x.id)).toContain(publisher.id);
      const s = await kana(`${uniq}しりーず`);
      expect((s.series as { id: number }[]).map((x) => x.id)).toContain(series.id);
    } finally {
      await db.creator.delete({ where: { id: creator.id } }).catch(() => {});
      await db.publisher.delete({ where: { id: publisher.id } }).catch(() => {});
      await db.series.delete({ where: { id: series.id } }).catch(() => {});
    }
  });

  it('カタカナの別名をひらがなで引くと matchedAlias が付き、カタカナの本名では付かない', async () => {
    const creator = await db.creator.create({
      data: { name: `${uniq}ヤマダ`, aliases: { create: [{ name: `${uniq}キュウメイギ` }] } }
    });
    try {
      const find = async (q: string) => {
        const res = await request(app).get(`/api/search-suggestions?q=${encodeURIComponent(q)}`);
        return (res.body.creators as { id: number }[]).find((x) => x.id === creator.id);
      };
      expect(await find(`${uniq}きゅうめいぎ`)).toMatchObject({
        matchedAlias: `${uniq}キュウメイギ`
      });
      const byName = await find(`${uniq}やまだ`);
      expect(byName).toBeDefined();
      expect(byName).not.toHaveProperty('matchedAlias');
      expect(byName).not.toHaveProperty('aliases');
    } finally {
      await db.creator.delete({ where: { id: creator.id } }).catch(() => {});
    }
  });
});

describe('GET /api/tags', () => {
  it('primaryParentTitle が含まれる', async () => {
    const parent = await db.tag.create({ data: { title: '作品A' } });
    await db.tag.create({ data: { title: '山田花子', primaryParentId: parent.id } });
    const res = await request(app).get('/api/tags');
    expect(res.status).toBe(200);
    const child = res.body.find((t: { name: string }) => t.name === '山田花子');
    expect(child.primaryParentTitle).toBe('作品A');
  });

  it('iconPath を返す（未設定は null）', async () => {
    await db.tag.create({ data: { title: '画像あり', iconPath: 'tags/1/icon-0123456789ab.png' } });
    await db.tag.create({ data: { title: '画像なし' } });
    const res = await request(app).get('/api/tags');
    const byName = (n: string) => res.body.find((t: { name: string }) => t.name === n);
    expect(byName('画像あり').iconPath).toBe('tags/1/icon-0123456789ab.png');
    expect(byName('画像なし').iconPath).toBeNull();
  });

  it('contentCount はゴミ箱とバリアントを除き、trashedCount はゴミ箱の作品だけを数える（usageCount は全付与のまま）', async () => {
    // マスタの件数を /tags（一覧基準）と揃えつつ、削除・統合の影響にはゴミ箱の内数を添えるため
    await db.contentType.upsert({
      where: { id: 'manga' },
      create: { id: 'manga', name: '漫画' },
      update: {}
    });
    const tag = await db.tag.create({ data: { title: '件数' } });
    const mk = (data: { deletedAt?: Date; parentContentId?: number }) =>
      db.content.create({ data: { title: '件数の作品', contentTypeId: 'manga', ...data } });
    const live = await mk({});
    const trashed = await mk({ deletedAt: new Date() });
    const variant = await mk({ parentContentId: live.id });
    const ids = [live.id, trashed.id, variant.id];
    try {
      await db.contentTagAssignment.createMany({
        data: ids.map((contentId) => ({ contentId, tagId: tag.id }))
      });
      const res = await request(app).get('/api/tags');
      const t = res.body.find((x: { name: string }) => x.name === '件数');
      expect(t).toMatchObject({ usageCount: 3, contentCount: 1, trashedCount: 1 });
    } finally {
      await db.contentTagAssignment.deleteMany({ where: { tagId: tag.id } });
      // バリアント子 → 親の順（親を先に消すと Cascade で子も消えるが、明示しておく）
      await db.content.deleteMany({ where: { id: { in: [variant.id, trashed.id, live.id] } } });
    }
  });

  it('primaryParentId がない場合 primaryParentTitle は null', async () => {
    await db.tag.create({ data: { title: '作品A' } });
    const res = await request(app).get('/api/tags');
    const tag = res.body.find((t: { name: string }) => t.name === '作品A');
    expect(tag.primaryParentTitle).toBeNull();
  });
});

/** 別名は公開 API（GET /api/tags）越しに確認する（DB 直読みだと実装詳細に寄る） */
async function fetchAliases(tagName: string): Promise<string[]> {
  const res = await request(app).get('/api/tags');
  const tag = res.body.find((t: { name: string }) => t.name === tagName);
  return [...((tag?.aliases as string[] | undefined) ?? [])].sort();
}

describe('GET /api/tags (別名)', () => {
  it('別名を aliases として返す', async () => {
    const tag = await db.tag.create({ data: { title: '山田太郎' } });
    await db.tagAlias.createMany({
      data: [
        { name: 'やまだたろう', tagId: tag.id },
        { name: '山田', tagId: tag.id }
      ]
    });
    const res = await request(app).get('/api/tags');
    expect(res.status).toBe(200);
    const found = res.body.find((t: { name: string }) => t.name === '山田太郎');
    // 並び順は API の契約ではないため集合として比較する
    expect([...found.aliases].sort()).toEqual(['やまだたろう', '山田'].sort());
  });

  it('別名がないタグの aliases は空配列', async () => {
    await db.tag.create({ data: { title: '別名なしタグ' } });
    const res = await request(app).get('/api/tags');
    const found = res.body.find((t: { name: string }) => t.name === '別名なしタグ');
    expect(found.aliases).toEqual([]);
  });
});

describe('POST /api/tags', () => {
  it('タグを作成できる', async () => {
    const res = await request(app).post('/api/tags').send({ name: '山田花子' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('山田花子');
  });

  it('primaryParentId を指定してタグを作成できる', async () => {
    const parent = await db.tag.create({ data: { title: '作品A' } });
    const res = await request(app)
      .post('/api/tags')
      .send({ name: '山田花子', primaryParentId: parent.id });
    expect(res.status).toBe(200);
    expect(res.body.primaryParentId).toBe(parent.id);
  });

  it('同じ親の下で同名タグは 409', async () => {
    const parent = await db.tag.create({ data: { title: '作品A' } });
    await db.tag.create({ data: { title: '山田花子', primaryParentId: parent.id } });
    const res = await request(app)
      .post('/api/tags')
      .send({ name: '山田花子', primaryParentId: parent.id });
    expect(res.status).toBe(409);
  });

  it('異なる親なら同名タグを作成できる', async () => {
    const parentA = await db.tag.create({ data: { title: '作品A' } });
    const parentB = await db.tag.create({ data: { title: '作品B' } });
    await db.tag.create({ data: { title: '山田花子', primaryParentId: parentA.id } });
    const res = await request(app)
      .post('/api/tags')
      .send({ name: '山田花子', primaryParentId: parentB.id });
    expect(res.status).toBe(200);
  });

  // SQLiteはNULL同士をUNIQUE制約で区別しないため、アプリ側バリデーションで防ぐ
  it('トップレベル（primaryParentId=null）で同名タグは 409', async () => {
    await db.tag.create({ data: { title: '山田花子' } });
    const res = await request(app).post('/api/tags').send({ name: '山田花子' });
    expect(res.status).toBe(409);
  });

  it('タグ名が空の場合は 400', async () => {
    const res = await request(app).post('/api/tags').send({ name: '' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/tags (別名)', () => {
  it('別名を付けてタグを作成できる', async () => {
    const res = await request(app)
      .post('/api/tags')
      .send({ name: '佐藤太郎', aliases: ['太郎', 'さとうたろう'] });

    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual(['さとうたろう', '太郎'].sort());
    expect(await fetchAliases('佐藤太郎')).toEqual(['さとうたろう', '太郎'].sort());
  });

  it('別名を指定しなければ空で作成される', async () => {
    const res = await request(app).post('/api/tags').send({ name: '別名なし' });

    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([]);
  });

  it('別名を NFC へ正規化して保存する', async () => {
    const nfc = 'バラード';
    const nfd = nfc.normalize('NFD');
    // 前提: リテラルが NFD で構築できている（編集経路で NFC 化されると検証にならない）
    expect(nfd).not.toBe(nfc);

    const res = await request(app)
      .post('/api/tags')
      .send({ name: '音楽', aliases: [nfd] });

    expect(res.status).toBe(200);
    expect(await fetchAliases('音楽')).toEqual([nfc]);
  });

  // 不変条件（同じ文字列が Tag.title と TagAlias.name の両方に立たない）を作成側でも守る
  it('別名が既存のタグ名と重複する場合は 409（タグも作られない）', async () => {
    await db.tag.create({ data: { title: '既存タグ' } });

    const res = await request(app)
      .post('/api/tags')
      .send({ name: '新タグ', aliases: ['既存タグ'] });

    expect(res.status).toBe(409);
    expect(await db.tag.findFirst({ where: { title: '新タグ' } })).toBeNull();
  });

  it('自分自身のタグ名と同じ別名は 409（タグも作られない）', async () => {
    const res = await request(app)
      .post('/api/tags')
      .send({ name: '重複', aliases: ['重複'] });

    expect(res.status).toBe(409);
    expect(await db.tag.findFirst({ where: { title: '重複' } })).toBeNull();
  });
});

describe('GET /api/tags (primaryParentId)', () => {
  it('primaryParentId がレスポンスに含まれる', async () => {
    const parent = await db.tag.create({ data: { title: '親タグ' } });
    await db.tag.create({ data: { title: '子タグ', primaryParentId: parent.id } });
    const res = await request(app).get('/api/tags');
    expect(res.status).toBe(200);
    const child = res.body.find((t: { name: string }) => t.name === '子タグ');
    expect(child).toBeDefined();
    expect(child.primaryParentId).toBe(parent.id);
  });

  it('primaryParentId がない場合は null', async () => {
    await db.tag.create({ data: { title: '単独タグ' } });
    const res = await request(app).get('/api/tags');
    const tag = res.body.find((t: { name: string }) => t.name === '単独タグ');
    expect(tag.primaryParentId).toBeNull();
  });
});

describe('PUT /api/tags/:id', () => {
  it('title を更新できる', async () => {
    const tag = await db.tag.create({ data: { title: '旧タイトル' } });
    const res = await request(app).put(`/api/tags/${tag.id}`).send({ title: '新タイトル' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('新タイトル');
  });

  it('categoryId を更新できる', async () => {
    const cat = await db.tagCategory.create({ data: { name: `__tagstest_cat_${Date.now()}` } });
    try {
      const tag = await db.tag.create({ data: { title: 'タグ', categoryId: null } });
      const res = await request(app).put(`/api/tags/${tag.id}`).send({ categoryId: cat.id });
      expect(res.status).toBe(200);
      expect(res.body.categoryId).toBe(cat.id);
    } finally {
      await db.tag.deleteMany({ where: { categoryId: cat.id } });
      await db.tagCategory.delete({ where: { id: cat.id } });
    }
  });

  it('primaryParentId を更新できる', async () => {
    const parent = await db.tag.create({ data: { title: '親' } });
    const tag = await db.tag.create({ data: { title: '子' } });
    const res = await request(app).put(`/api/tags/${tag.id}`).send({ primaryParentId: parent.id });
    expect(res.status).toBe(200);
    expect(res.body.primaryParentId).toBe(parent.id);
  });

  it('parentIds を更新できる（TagRelation の再作成）', async () => {
    const p1 = await db.tag.create({ data: { title: '親1' } });
    const p2 = await db.tag.create({ data: { title: '親2' } });
    const tag = await db.tag.create({ data: { title: '対象' } });
    const res = await request(app)
      .put(`/api/tags/${tag.id}`)
      .send({ parentIds: [p1.id, p2.id] });
    expect(res.status).toBe(200);
    const relations = await db.tagRelation.findMany({ where: { childId: tag.id } });
    expect(relations).toHaveLength(2);
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app).put('/api/tags/99999').send({ title: 'x' });
    expect(res.status).toBe(404);
  });
});

describe('PUT /api/tags/:id (別名)', () => {
  it('aliases を指定すると別名を入れ替える', async () => {
    const tag = await db.tag.create({ data: { title: '山田太郎' } });
    await db.tagAlias.create({ data: { name: '旧別名', tagId: tag.id } });

    const res = await request(app)
      .put(`/api/tags/${tag.id}`)
      .send({ aliases: ['やまだたろう', '太郎'] });

    expect(res.status).toBe(200);
    expect(await fetchAliases('山田太郎')).toEqual(['やまだたろう', '太郎'].sort());
  });

  it('aliases に空配列を渡すと別名を全消しする', async () => {
    const tag = await db.tag.create({ data: { title: '山田太郎' } });
    await db.tagAlias.create({ data: { name: '旧別名', tagId: tag.id } });

    const res = await request(app).put(`/api/tags/${tag.id}`).send({ aliases: [] });

    expect(res.status).toBe(200);
    expect(await fetchAliases('山田太郎')).toEqual([]);
  });

  // macOS のファイル名由来テキストは NFD で入ってくる（docs/lessons.md）。
  // 別名は「入力を引き当てるキー」なので保存時に NFC へ寄せないと解決に失敗する
  it('別名を NFC 正規化して保存する', async () => {
    const nfc = 'バラード'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc); // 前提: 本当に NFD であること

    const tag = await db.tag.create({ data: { title: '音楽タグ' } });
    const res = await request(app)
      .put(`/api/tags/${tag.id}`)
      .send({ aliases: [nfd] });

    expect(res.status).toBe(200);
    expect(await fetchAliases('音楽タグ')).toEqual([nfc]);
  });

  it('前後の空白を落とし、正規化後に同じになる別名は1つに畳む', async () => {
    const nfc = 'バラード'.normalize('NFC');
    const tag = await db.tag.create({ data: { title: '音楽タグ' } });

    const res = await request(app)
      .put(`/api/tags/${tag.id}`)
      .send({ aliases: [nfc, `  ${nfc.normalize('NFD')} `, '   '] });

    expect(res.status).toBe(200);
    expect(await fetchAliases('音楽タグ')).toEqual([nfc]);
  });

  // 「未指定 = 現状維持」と「空配列 = クリア」の区別。ここが壊れると
  // 名前だけ変える更新で統合由来の別名が黙って消える
  it('aliases 未指定なら既存の別名に触らない', async () => {
    const tag = await db.tag.create({ data: { title: '山田太郎' } });
    await db.tagAlias.create({ data: { name: 'やまだたろう', tagId: tag.id } });

    const res = await request(app).put(`/api/tags/${tag.id}`).send({ title: '山田太郎（改）' });

    expect(res.status).toBe(200);
    expect(await fetchAliases('山田太郎（改）')).toEqual(['やまだたろう']);
  });
});

// タイトルの保存形式。別名（normalizeAliasList / assertTitleNotAliased）は既に NFC 済みで、
// title だけが素通りしていた。tagResolver は NFC で引くため、NFD のまま保存された title は
// 二度と引き当てられず同名タグが増える（docs/lessons.md「Unicode 正規化（NFC/NFD）と検索の不一致」）
describe('POST/PUT /api/tags (タイトルの NFC 正規化)', () => {
  /** NFD リテラルはソース直書きだと編集経路で NFC 化され得るため実行時に構築する */
  const makeNfdPair = () => {
    const nfc = 'バラード'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc); // 前提: 本当に NFD であること
    return { nfc, nfd };
  };

  it('NFD で送ったタグ名を NFC で保存する', async () => {
    const { nfc, nfd } = makeNfdPair();

    const res = await request(app).post('/api/tags').send({ name: nfd });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe(nfc);
    expect(await db.tag.findFirst({ where: { title: nfd } })).toBeNull();
    expect(await db.tag.findFirst({ where: { title: nfc } })).not.toBeNull();
  });

  it('NFC 保存済みのタグ名を NFD で送ると 409（重複行を作らない）', async () => {
    const { nfc, nfd } = makeNfdPair();
    await db.tag.create({ data: { title: nfc } });

    const res = await request(app).post('/api/tags').send({ name: nfd });

    expect(res.status).toBe(409);
    expect(await db.tag.count({ where: { title: { in: [nfc, nfd] } } })).toBe(1);
  });

  // 正規化は「同じ文字の別表現」を畳むだけ。大小は Tag.title の @@unique と同じく区別する
  it('大文字と小文字だけが違う名前は 409 にならず別タグになる', async () => {
    await db.tag.create({ data: { title: 'ABC' } });

    const res = await request(app).post('/api/tags').send({ name: 'abc' });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe('abc');
    expect(await db.tag.count({ where: { title: { in: ['ABC', 'abc'] } } })).toBe(2);
  });

  it('PUT で NFD のタイトルを送っても NFC で保存する', async () => {
    const { nfc, nfd } = makeNfdPair();
    const tag = await db.tag.create({ data: { title: '旧タイトル' } });

    const res = await request(app).put(`/api/tags/${tag.id}`).send({ title: nfd });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe(nfc);
    expect((await db.tag.findUnique({ where: { id: tag.id } }))?.title).toBe(nfc);
  });
});

// 不変条件: 同じ文字列が Tag.title と TagAlias.name の両方に存在してはならない
// （tagResolver が「別名 → タグ本体 → 新規作成」の順で引くため、破れると解決先が曖昧になる）。
// クロステーブルなので DB 制約では表現できず、書き込みの両側でアプリが守る
describe('タグ名と別名の不変条件', () => {
  it('別名として登録済みの名前でタグを作ろうとすると 409', async () => {
    const other = await db.tag.create({ data: { title: '山田太郎' } });
    await db.tagAlias.create({ data: { name: 'たろう', tagId: other.id } });

    const res = await request(app).post('/api/tags').send({ name: 'たろう' });

    expect(res.status).toBe(409);
    expect(res.body.error).toContain('別名');
  });

  it('別名として登録済みの名前へ title を変更しようとすると 409', async () => {
    const other = await db.tag.create({ data: { title: '山田太郎' } });
    await db.tagAlias.create({ data: { name: 'たろう', tagId: other.id } });
    const target = await db.tag.create({ data: { title: '別のタグ' } });

    const res = await request(app).put(`/api/tags/${target.id}`).send({ title: 'たろう' });

    expect(res.status).toBe(409);
    expect(res.body.error).toContain('別名');
  });

  it('既存タグと同じ名前を別名に登録しようとすると 409', async () => {
    await db.tag.create({ data: { title: '既存タグ' } });
    const target = await db.tag.create({ data: { title: '対象タグ' } });

    const res = await request(app)
      .put(`/api/tags/${target.id}`)
      .send({ aliases: ['既存タグ'] });

    expect(res.status).toBe(409);
    expect(res.body.error).toContain('タグ');
    expect(await fetchAliases('対象タグ')).toEqual([]);
  });

  // 統合・改名の主要導線: 改名しつつ旧名を別名に落とす更新を1リクエストで通す
  it('自分自身の title と同じ名前は別名にできる（改名 + 旧名の別名化）', async () => {
    const tag = await db.tag.create({ data: { title: '旧名' } });

    const res = await request(app)
      .put(`/api/tags/${tag.id}`)
      .send({ title: '新名', aliases: ['旧名'] });

    expect(res.status).toBe(200);
    expect(await fetchAliases('新名')).toEqual(['旧名']);
  });

  // 分割: 「1つの表記 → 複数タグ」を表せる（TagAlias の主キーは [name, tagId]）
  it('同じ別名を複数のタグに登録できる', async () => {
    const a = await db.tag.create({ data: { title: 'タグA' } });
    const b = await db.tag.create({ data: { title: 'タグB' } });

    const resA = await request(app)
      .put(`/api/tags/${a.id}`)
      .send({ aliases: ['共通の旧名'] });
    const resB = await request(app)
      .put(`/api/tags/${b.id}`)
      .send({ aliases: ['共通の旧名'] });

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
    expect(await fetchAliases('タグA')).toEqual(['共通の旧名']);
    expect(await fetchAliases('タグB')).toEqual(['共通の旧名']);
  });
});

describe('DELETE /api/tags/:id', () => {
  it('タグを削除できる', async () => {
    const tag = await db.tag.create({ data: { title: '削除対象' } });
    const res = await request(app).delete(`/api/tags/${tag.id}`);
    expect(res.status).toBe(200);
    const found = await db.tag.findUnique({ where: { id: tag.id } });
    expect(found).toBeNull();
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app).delete('/api/tags/99999');
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/tags/:id - タグ画像の掃除', () => {
  it('タグを消すと画像ディレクトリも消える（他のタグの画像は残る）', async () => {
    const tag = await db.tag.create({ data: { title: '消す' } });
    const other = await db.tag.create({ data: { title: '残す' } });
    const file = (id: number) => path.join(dataDir, 'tags', String(id), 'icon-0123456789ab.png');
    for (const id of [tag.id, other.id]) {
      fs.mkdirSync(path.dirname(file(id)), { recursive: true });
      fs.writeFileSync(file(id), 'png');
    }

    const res = await request(app).delete(`/api/tags/${tag.id}`);

    expect(res.status).toBe(200);
    expect(fs.existsSync(path.dirname(file(tag.id)))).toBe(false);
    expect(fs.existsSync(file(other.id))).toBe(true);
  });

  it('画像が無いタグでも削除できる', async () => {
    const tag = await db.tag.create({ data: { title: '画像なし' } });
    expect((await request(app).delete(`/api/tags/${tag.id}`)).status).toBe(200);
  });
});

afterAll(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('タグの adult（R18）の受け渡し', () => {
  it('GET /tags の各行に adult が載る', async () => {
    await db.tag.create({ data: { title: '成人', adult: true } });
    await db.tag.create({ data: { title: '一般' } });
    const res = await request(app).get('/api/tags');
    const byName = (n: string) => res.body.find((t: { name: string }) => t.name === n);
    expect(byName('成人').adult).toBe(true);
    expect(byName('一般').adult).toBe(false);
  });

  it('POST: adult を保存でき、未指定は false', async () => {
    const a = await request(app).post('/api/tags').send({ name: 'R18', adult: true });
    expect(a.status).toBe(200);
    expect(a.body.adult).toBe(true);
    expect((await db.tag.findUniqueOrThrow({ where: { id: a.body.id } })).adult).toBe(true);
    const b = await request(app).post('/api/tags').send({ name: '一般' });
    expect(b.body.adult).toBe(false);
  });

  it.each([null, 'true', 1])('POST: adult が boolean 以外（%s）は 400', async (adult) => {
    const res = await request(app).post('/api/tags').send({ name: '不正', adult });
    expect(res.status).toBe(400);
    expect(await db.tag.count({ where: { title: '不正' } })).toBe(0);
  });

  it('PUT: adult を変更でき、未指定なら維持する', async () => {
    const tag = await db.tag.create({ data: { title: 'T' } });
    const on = await request(app).put(`/api/tags/${tag.id}`).send({ adult: true });
    expect(on.status).toBe(200);
    expect(on.body.adult).toBe(true);
    const keep = await request(app).put(`/api/tags/${tag.id}`).send({ title: 'T2' });
    expect(keep.body.adult).toBe(true);
    const off = await request(app).put(`/api/tags/${tag.id}`).send({ adult: false });
    expect(off.body.adult).toBe(false);
  });

  it.each([null, 'false', 0])(
    'PUT: adult が boolean 以外（%s）は 400 で何も変えない',
    async (adult) => {
      const tag = await db.tag.create({ data: { title: 'T', adult: true } });
      const res = await request(app).put(`/api/tags/${tag.id}`).send({ title: '変更', adult });
      expect(res.status).toBe(400);
      const after = await db.tag.findUniqueOrThrow({ where: { id: tag.id } });
      expect(after.title).toBe('T');
      expect(after.adult).toBe(true);
    }
  );

  it('PUT: adult が変わったときだけ統計キャッシュ（library）を無効化する', async () => {
    const mod = await import('../helpers/stats/statsCache');
    const spy = vi.spyOn(mod, 'invalidateStatsCache');
    const tag = await db.tag.create({ data: { title: 'T' } });
    await request(app).put(`/api/tags/${tag.id}`).send({ title: 'T3' });
    await request(app).put(`/api/tags/${tag.id}`).send({ adult: false });
    expect(spy).not.toHaveBeenCalled();
    await request(app).put(`/api/tags/${tag.id}`).send({ adult: true });
    expect(spy).toHaveBeenCalledWith('library');
    spy.mockRestore();
  });
});
