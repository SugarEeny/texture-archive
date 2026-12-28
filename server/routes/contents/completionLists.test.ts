// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { createContentsRouter } from '../contents';
import { writeAppSettings, defaultAppSettings } from '../../helpers/appSettings';
import type { CompletionList } from '../../helpers/appSettings';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';

const testDbPath = path.resolve(__dirname, '../../../prisma/test19.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;
let app: express.Application;
const tmpDirs: string[] = [];

const VARIANT_LIST: CompletionList = {
  id: 'v',
  name: 'バリアント',
  relation: 'variants',
  enabled: true,
  hideIfEmpty: true,
  showWhen: [],
  limit: 20
};
const SERIES_LIST: CompletionList = {
  id: 's',
  name: 'シリーズ',
  relation: 'series',
  enabled: true,
  hideIfEmpty: true,
  showWhen: [],
  limit: 20
};
const PUBLISHER_LIST: CompletionList = {
  id: 'p',
  name: '出版社',
  relation: 'publisher',
  enabled: true,
  hideIfEmpty: true,
  showWhen: [],
  limit: 20
};
const CREATOR_LIST: CompletionList = {
  id: 'c',
  name: '著者',
  relation: 'creator',
  enabled: true,
  hideIfEmpty: true,
  showWhen: [],
  limit: 20
};

async function mkApp(lists: CompletionList[]) {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-cl-'));
  tmpDirs.push(dataDir);
  await writeAppSettings(dataDir, { ...defaultAppSettings, completionLists: lists });
  const a = express();
  a.use(express.json());
  a.use(stubAuth());
  a.use('/api', createContentsRouter(db, dataDir));
  return a;
}

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  await db.contentCreatorAssignment.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentSubscription.deleteMany();
  await db.contentSocialMedia.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.contentFile.deleteMany();
  await db.priceRecord.deleteMany();
  await db.content.deleteMany();
  await db.publisher.deleteMany();
  await db.creator.deleteMany();
  await db.series.deleteMany();
  await db.subscriptionPlan.deleteMany();

  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'マンガ' },
    update: {}
  });
  await db.maturityRating.upsert({
    where: { id: 'all' },
    create: { id: 'all', name: '全年齢' },
    update: {}
  });
  await db.creatorType.upsert({
    where: { id: 'author' },
    create: { id: 'author', name: '著者' },
    update: {}
  });
  await db.platform.upsert({
    where: { name: 'テスト書店2' },
    create: { name: 'テスト書店2', type: 'subscription' },
    update: {}
  });
  await db.platform.upsert({
    where: { name: 'テスト書店' },
    create: { name: 'テスト書店', type: 'purchase' },
    update: {}
  });
});

afterEach(async () => {
  await db.contentCreatorAssignment.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentSubscription.deleteMany();
  await db.contentSocialMedia.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.contentFile.deleteMany();
  await db.priceRecord.deleteMany();
  await db.content.deleteMany();
  await db.publisher.deleteMany();
  await db.creator.deleteMany();
  await db.series.deleteMany();
  await db.subscriptionPlan.deleteMany();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('GET /api/contents/:id/completion-lists', () => {
  it('存在しない ID は 404', async () => {
    app = await mkApp([SERIES_LIST]);
    const res = await request(app).get('/api/contents/99999/completion-lists');
    expect(res.status).toBe(404);
  });

  it('有効なリストがなければ空配列を返す', async () => {
    app = await mkApp([]);
    const pub = await db.publisher.create({ data: { name: 'P1' } });
    const c = await db.content.create({
      data: { title: 'A', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    await db.contentPurchase.create({ data: { contentId: c.id, publisherId: pub.id } });

    const res = await request(app).get(`/api/contents/${c.id}/completion-lists`);
    expect(res.status).toBe(200);
    expect(res.body.lists).toEqual([]);
  });

  describe('series リレーション', () => {
    it('同一シリーズの作品をシリーズリストに返す', async () => {
      app = await mkApp([SERIES_LIST]);
      const s = await db.series.create({ data: { title: 'テストシリーズ' } });
      const pub = await db.publisher.create({ data: { name: 'P1' } });
      const vol1 = await db.content.create({
        data: {
          title: '1巻',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          seriesId: s.id,
          volNumber: 1
        }
      });
      const vol2 = await db.content.create({
        data: {
          title: '2巻',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          seriesId: s.id,
          volNumber: 2
        }
      });
      await db.contentPurchase.create({ data: { contentId: vol1.id, publisherId: pub.id } });
      await db.contentPurchase.create({ data: { contentId: vol2.id, publisherId: pub.id } });

      const res = await request(app).get(`/api/contents/${vol1.id}/completion-lists`);
      expect(res.status).toBe(200);
      const seriesList = res.body.lists.find((l: { id: string }) => l.id === 's');
      expect(seriesList).toBeDefined();
      expect(seriesList.items).toHaveLength(1);
      expect(seriesList.items[0].id).toBe(vol2.id);
      // 各アイテムに contentTypeId と volNumber が含まれる
      expect(seriesList.items[0].contentTypeId).toBe('manga');
      expect(seriesList.items[0].volNumber).toBe(2);
    });

    it('シリーズなし作品はシリーズリストを hideIfEmpty=true で除外する', async () => {
      app = await mkApp([SERIES_LIST]);
      const pub = await db.publisher.create({ data: { name: 'P1' } });
      const c = await db.content.create({
        data: { title: 'A', contentTypeId: 'manga', maturityRatingId: 'all' }
      });
      await db.contentPurchase.create({ data: { contentId: c.id, publisherId: pub.id } });

      const res = await request(app).get(`/api/contents/${c.id}/completion-lists`);
      expect(res.status).toBe(200);
      expect(res.body.lists).toHaveLength(0);
    });

    it('volNumber なし作品は巻数付きの後に来て releaseDate/title/createdAt でタイブレークされる', async () => {
      app = await mkApp([SERIES_LIST]);
      const s = await db.series.create({ data: { title: 'MultiSort' } });
      const pub = await db.publisher.create({ data: { name: 'P1' } });

      // 基準作品（テスト対象 content）
      const base = await db.content.create({
        data: {
          title: 'base',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          seriesId: s.id,
          volNumber: 0
        }
      });
      // volNumber あり: vol2(2), vol1(1) → 昇順で vol1 → vol2
      const vol1 = await db.content.create({
        data: {
          title: '1巻',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          seriesId: s.id,
          volNumber: 1
        }
      });
      const vol2 = await db.content.create({
        data: {
          title: '2巻',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          seriesId: s.id,
          volNumber: 2
        }
      });
      // volNumber なし: releaseDate 新しい方(nullRelease2) が後
      const nullRelease1 = await db.content.create({
        data: {
          title: 'nullA',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          seriesId: s.id,
          volNumber: null,
          releaseDate: new Date('2024-01-01')
        }
      });
      const nullRelease2 = await db.content.create({
        data: {
          title: 'nullB',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          seriesId: s.id,
          volNumber: null,
          releaseDate: new Date('2024-06-01')
        }
      });
      // volNumber なし + releaseDate なし: title でタイブレーク
      const nullTitleZ = await db.content.create({
        data: {
          title: 'Z',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          seriesId: s.id,
          volNumber: null
        }
      });
      const nullTitleA = await db.content.create({
        data: {
          title: 'A',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          seriesId: s.id,
          volNumber: null
        }
      });

      for (const c of [base, vol1, vol2, nullRelease1, nullRelease2, nullTitleZ, nullTitleA]) {
        await db.contentPurchase.create({ data: { contentId: c.id, publisherId: pub.id } });
      }

      const res = await request(app).get(`/api/contents/${base.id}/completion-lists`);
      expect(res.status).toBe(200);
      const seriesList = res.body.lists.find((l: { id: string }) => l.id === 's');
      expect(seriesList).toBeDefined();

      const ids = seriesList.items.map((i: { id: number }) => i.id);
      // 期待順: vol1 → vol2 → nullRelease1 → nullRelease2 → nullTitleA(title:'A') → nullTitleZ(title:'Z')
      expect(ids).toEqual([
        vol1.id,
        vol2.id,
        nullRelease1.id,
        nullRelease2.id,
        nullTitleA.id,
        nullTitleZ.id
      ]);
    });

    it('soft-deleted シリーズ作品はリストに含まれない', async () => {
      app = await mkApp([SERIES_LIST]);
      const s = await db.series.create({ data: { title: 'S' } });
      const pub = await db.publisher.create({ data: { name: 'P1' } });
      const vol1 = await db.content.create({
        data: {
          title: '1巻',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          seriesId: s.id,
          volNumber: 1
        }
      });
      const vol2 = await db.content.create({
        data: {
          title: '2巻',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          seriesId: s.id,
          volNumber: 2,
          deletedAt: new Date()
        }
      });
      await db.contentPurchase.create({ data: { contentId: vol1.id, publisherId: pub.id } });
      await db.contentPurchase.create({ data: { contentId: vol2.id, publisherId: pub.id } });

      const res = await request(app).get(`/api/contents/${vol1.id}/completion-lists`);
      const seriesList = res.body.lists.find((l: { id: string }) => l.id === 's');
      // hideIfEmpty=true なので削除済みのみ → リスト自体が除外される
      expect(seriesList).toBeUndefined();
    });
  });

  describe('publisher リレーション', () => {
    it('同じ出版社の他作品をリストに返す', async () => {
      app = await mkApp([PUBLISHER_LIST]);
      const pub = await db.publisher.create({ data: { name: 'PubA' } });
      const c1 = await db.content.create({
        data: { title: 'A', contentTypeId: 'manga', maturityRatingId: 'all' }
      });
      const c2 = await db.content.create({
        data: { title: 'B', contentTypeId: 'manga', maturityRatingId: 'all' }
      });
      await db.contentPurchase.create({ data: { contentId: c1.id, publisherId: pub.id } });
      await db.contentPurchase.create({ data: { contentId: c2.id, publisherId: pub.id } });

      const res = await request(app).get(`/api/contents/${c1.id}/completion-lists`);
      const pubList = res.body.lists.find((l: { id: string }) => l.id === 'p');
      expect(pubList).toBeDefined();
      expect(pubList.items).toHaveLength(1);
      expect(pubList.items[0].id).toBe(c2.id);
    });

    it('出版社が設定されていない作品（subscription）では publisher リストは空→非表示', async () => {
      app = await mkApp([PUBLISHER_LIST]);
      const creator = await db.creator.create({ data: { name: 'Author' } });
      const c = await db.content.create({
        data: { title: 'A', contentTypeId: 'manga', maturityRatingId: 'all' }
      });
      await db.contentSubscription.create({ data: { contentId: c.id, authorId: creator.id } });

      const res = await request(app).get(`/api/contents/${c.id}/completion-lists`);
      expect(res.status).toBe(200);
      expect(res.body.lists).toHaveLength(0);
    });
  });

  describe('publisher リレーション（作者の購入作品）', () => {
    it('サークルを持たない（作者から買った）購入作品では publisher リストは空→非表示', async () => {
      // publisherId が null のまま findMany({ publisherId: null }) すると、
      // 同じく null の作品が全部「同じ出版社」として返ってしまう
      app = await mkApp([PUBLISHER_LIST]);
      const creator = await db.creator.create({ data: { name: 'Author' } });
      const c1 = await db.content.create({
        data: { title: 'A', contentTypeId: 'manga', maturityRatingId: 'all' }
      });
      const c2 = await db.content.create({
        data: { title: 'B', contentTypeId: 'manga', maturityRatingId: 'all' }
      });
      await db.contentPurchase.create({ data: { contentId: c1.id, authorId: creator.id } });
      await db.contentPurchase.create({ data: { contentId: c2.id, authorId: creator.id } });

      const res = await request(app).get(`/api/contents/${c1.id}/completion-lists`);
      expect(res.status).toBe(200);
      expect(res.body.lists).toHaveLength(0);
    });
  });

  describe('creator リレーション', () => {
    it('同じ著者の他作品をリストに返す', async () => {
      app = await mkApp([CREATOR_LIST]);
      const author = await db.creator.create({ data: { name: '著者A' } });
      const pub = await db.publisher.create({ data: { name: 'P' } });
      const c1 = await db.content.create({
        data: { title: 'A', contentTypeId: 'manga', maturityRatingId: 'all' }
      });
      const c2 = await db.content.create({
        data: { title: 'B', contentTypeId: 'manga', maturityRatingId: 'all' }
      });
      await db.contentPurchase.create({ data: { contentId: c1.id, publisherId: pub.id } });
      await db.contentPurchase.create({ data: { contentId: c2.id, publisherId: pub.id } });
      await db.contentCreatorAssignment.create({
        data: { contentId: c1.id, creatorId: author.id, creatorTypeId: 'author' }
      });
      await db.contentCreatorAssignment.create({
        data: { contentId: c2.id, creatorId: author.id, creatorTypeId: 'author' }
      });

      const res = await request(app).get(`/api/contents/${c1.id}/completion-lists`);
      const creatorList = res.body.lists.find((l: { id: string }) => l.id === 'c');
      expect(creatorList).toBeDefined();
      expect(creatorList.items).toHaveLength(1);
      expect(creatorList.items[0].id).toBe(c2.id);
    });
  });

  describe('variants リレーション', () => {
    it('同じ作品のバリアントをリストに返す', async () => {
      app = await mkApp([VARIANT_LIST]);
      const pub = await db.publisher.create({ data: { name: 'P' } });
      const main = await db.content.create({
        data: { title: 'メイン', contentTypeId: 'manga', maturityRatingId: 'all' }
      });
      const variant = await db.content.create({
        data: {
          title: 'バリアント',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          parentContentId: main.id
        }
      });
      await db.contentPurchase.create({ data: { contentId: main.id, publisherId: pub.id } });
      await db.contentPurchase.create({ data: { contentId: variant.id, publisherId: pub.id } });

      const res = await request(app).get(`/api/contents/${main.id}/completion-lists`);
      const variantList = res.body.lists.find((l: { id: string }) => l.id === 'v');
      expect(variantList).toBeDefined();
      expect(variantList.items).toHaveLength(1);
      expect(variantList.items[0].id).toBe(variant.id);
    });

    it('バリアントなし作品は variants リストを hideIfEmpty=true で除外', async () => {
      app = await mkApp([VARIANT_LIST]);
      const pub = await db.publisher.create({ data: { name: 'P' } });
      const c = await db.content.create({
        data: { title: 'A', contentTypeId: 'manga', maturityRatingId: 'all' }
      });
      await db.contentPurchase.create({ data: { contentId: c.id, publisherId: pub.id } });

      const res = await request(app).get(`/api/contents/${c.id}/completion-lists`);
      expect(res.body.lists).toHaveLength(0);
    });
  });

  describe('showWhen フィルタリング', () => {
    it("showWhen=['subscription'] のリストは purchase 作品で非表示", async () => {
      const subscriptionOnlyList: CompletionList = { ...CREATOR_LIST, showWhen: ['subscription'] };
      app = await mkApp([subscriptionOnlyList]);
      const pub = await db.publisher.create({ data: { name: 'P' } });
      const c = await db.content.create({
        data: { title: 'A', contentTypeId: 'manga', maturityRatingId: 'all' }
      });
      await db.contentPurchase.create({ data: { contentId: c.id, publisherId: pub.id } });

      const res = await request(app).get(`/api/contents/${c.id}/completion-lists`);
      expect(res.status).toBe(200);
      expect(res.body.lists).toHaveLength(0);
    });

    it('showWhen=[] のリストは全 platformType で表示', async () => {
      const alwaysShow: CompletionList = { ...PUBLISHER_LIST, showWhen: [], hideIfEmpty: false };
      app = await mkApp([alwaysShow]);
      const pub = await db.publisher.create({ data: { name: 'P' } });
      const c = await db.content.create({
        data: { title: 'A', contentTypeId: 'manga', maturityRatingId: 'all' }
      });
      await db.contentPurchase.create({ data: { contentId: c.id, publisherId: pub.id } });

      const res = await request(app).get(`/api/contents/${c.id}/completion-lists`);
      // hideIfEmpty=false なので空でも表示される
      expect(res.body.lists).toHaveLength(1);
    });
  });

  describe('enabled フラグ', () => {
    it('enabled=false のリストはスキップされる', async () => {
      const disabled: CompletionList = { ...SERIES_LIST, enabled: false };
      app = await mkApp([disabled]);
      const s = await db.series.create({ data: { title: 'S' } });
      const pub = await db.publisher.create({ data: { name: 'P' } });
      const c1 = await db.content.create({
        data: {
          title: '1巻',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          seriesId: s.id,
          volNumber: 1
        }
      });
      const c2 = await db.content.create({
        data: {
          title: '2巻',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          seriesId: s.id,
          volNumber: 2
        }
      });
      await db.contentPurchase.create({ data: { contentId: c1.id, publisherId: pub.id } });
      await db.contentPurchase.create({ data: { contentId: c2.id, publisherId: pub.id } });

      const res = await request(app).get(`/api/contents/${c1.id}/completion-lists`);
      expect(res.body.lists).toHaveLength(0);
    });
  });
});
