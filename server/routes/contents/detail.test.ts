// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import path from 'path';
import { createContentsRouter } from '../contents';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';

const testDbPath = path.resolve(__dirname, '../../../prisma/test20.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createContentsRouter(db, '/tmp/test-data'));

let contentId: number;

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  // クリーンアップ
  await db.contentBookmark.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentFile.deleteMany();
  await db.priceRecord.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentSubscription.deleteMany();
  await db.contentSocialMedia.deleteMany();
  await db.content.deleteMany();
  await db.publisher.deleteMany();
  await db.creator.deleteMany();
  await db.tag.deleteMany();
  await db.series.deleteMany();

  await db.contentType.upsert({
    where: { id: 'video' },
    create: { id: 'video', name: '動画' },
    update: {}
  });
  await db.maturityRating.upsert({
    where: { id: 'all' },
    create: { id: 'all', name: '全年齢' },
    update: {}
  });
  await db.creatorType.upsert({
    where: { id: 'illust' },
    create: { id: 'illust', name: 'イラスト' },
    update: {}
  });

  const publisher = await db.publisher.create({ data: { name: 'テスト出版社' } });
  const content = await db.content.create({
    data: {
      title: 'テスト動画',
      contentTypeId: 'video',
      maturityRatingId: 'all',
      releaseDate: new Date('2024-06-15')
    }
  });
  await db.contentPurchase.create({
    data: { contentId: content.id, publisherId: publisher.id }
  });

  // ファイル
  await db.contentFile.createMany({
    data: [
      { contentId: content.id, fileIndex: 1, fileName: 'ep02.mkv', length: 180000 },
      { contentId: content.id, fileIndex: 0, fileName: 'ep01.mkv', length: 120000 }
    ]
  });

  // ブックマーク
  await db.contentBookmark.create({
    data: {
      userId: TEST_USER_ID,
      contentId: content.id,
      fileIndex: 0,
      positionStart: 5000,
      comment: 'テスト'
    }
  });

  contentId = content.id;
});

afterEach(async () => {
  await db.contentBookmark.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentFile.deleteMany();
  await db.priceRecord.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentSubscription.deleteMany();
  await db.contentSocialMedia.deleteMany();
  await db.content.deleteMany();
  await db.publisher.deleteMany();
  await db.creator.deleteMany();
  await db.tag.deleteMany();
  await db.series.deleteMany();
});

describe('GET /api/contents/:id', () => {
  it('存在するIDで 200 とコンテンツ詳細を返す', async () => {
    const res = await request(app).get(`/api/contents/${contentId}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(contentId);
    expect(res.body.title).toBe('テスト動画');
    expect(res.body.contentTypeName).toBe('動画');
    expect(res.body.maturityRatingLabel).toBe('全年齢');
    expect(res.body.publisherName).toBe('テスト出版社');
  });

  it('紹介文（description）を返す。未設定なら null', async () => {
    const none = await request(app).get(`/api/contents/${contentId}`);
    expect(none.body.description).toBeNull();

    await db.content.update({
      where: { id: contentId },
      data: { description: '## あらすじ\n本文' }
    });
    const res = await request(app).get(`/api/contents/${contentId}`);
    expect(res.body.description).toBe('## あらすじ\n本文');
  });

  it('存在しないIDで 404 を返す', async () => {
    const res = await request(app).get('/api/contents/99999');
    expect(res.status).toBe(404);
  });

  it('旧 articles キーは返さない（記事は作品として扱う）', async () => {
    const res = await request(app).get(`/api/contents/${contentId}`);
    expect(res.body).not.toHaveProperty('articles');
  });

  it('files が fileIndex 昇順で返る', async () => {
    const res = await request(app).get(`/api/contents/${contentId}`);
    expect(res.body.files).toHaveLength(2);
    expect(res.body.files[0].fileIndex).toBe(0);
    expect(res.body.files[0].fileName).toBe('ep01.mkv');
    expect(res.body.files[1].fileIndex).toBe(1);
  });

  it('files に originalName が必ず載る（元の名前があれば値・無ければ null）', async () => {
    await db.contentFile.updateMany({
      where: { contentId, fileIndex: 0 },
      data: { originalName: '元の名前.mkv' }
    });
    const res = await request(app).get(`/api/contents/${contentId}`);
    expect(res.body.files[0].originalName).toBe('元の名前.mkv');
    expect(res.body.files[1].originalName).toBeNull();
  });

  it('必須フィールドが全て含まれる', async () => {
    const res = await request(app).get(`/api/contents/${contentId}`);
    const body = res.body;

    const requiredFields = [
      'id',
      'title',
      'score',
      'releaseDate',
      'releasedAt',
      'path',
      'thumbnailUrl',
      'createdAt',
      'updatedAt',
      'contentTypeId',
      'contentTypeName',
      'maturityRatingId',
      'maturityRatingLabel',
      'platformName',
      'publisherName',
      'seriesTitle',
      'authorName',
      'authorId',
      'subscriptionPlanName',
      'socialMediaAuthorName',
      'socialMediaAuthorId',
      'creatorList',
      'tags',
      'files',
      'progress',
      'bookmarks',
      'priceRecords',
      'childVariants',
      'parentContent',
      'progressPercent',
      'isCompleted'
    ];
    for (const field of requiredFields) {
      expect(body).toHaveProperty(field);
    }
  });

  it('子の parentContent は本体の platformType を持つ（子自身が購入情報を持たなくても）', async () => {
    const child = await db.content.create({
      data: {
        title: '子のバリアント',
        contentTypeId: 'video',
        maturityRatingId: 'all',
        parentContentId: contentId
      }
    });
    const res = await request(app).get(`/api/contents/${child.id}`);
    expect(res.body.platformType).toBe('other');
    expect(res.body.parentContent).toEqual({
      id: contentId,
      title: res.body.parentContent.title,
      platformType: 'purchase'
    });
  });

  it('bookmarks が含まれる', async () => {
    const res = await request(app).get(`/api/contents/${contentId}`);
    expect(res.body.bookmarks).toHaveLength(1);
    expect(res.body.bookmarks[0].comment).toBe('テスト');
  });

  it('relatedSeries フィールドが含まれる（シリーズなしの場合は空配列）', async () => {
    const res = await request(app).get(`/api/contents/${contentId}`);
    expect(res.body).toHaveProperty('relatedSeries');
    expect(res.body.relatedSeries).toEqual([]);
  });

  it('シリーズページへ遷移できるよう seriesId を返す（未設定なら null）', async () => {
    const before = await request(app).get(`/api/contents/${contentId}`);
    expect(before.body.seriesId).toBeNull();

    const series = await db.series.create({ data: { title: 'seriesId 検証用' } });
    await db.content.update({ where: { id: contentId }, data: { seriesId: series.id } });

    const after = await request(app).get(`/api/contents/${contentId}`);
    expect(after.body.seriesId).toBe(series.id);
  });

  it('同一シリーズの別コンテンツが relatedSeries に含まれる', async () => {
    // シリーズを作成してコンテンツに紐付け
    const series = await db.series.create({ data: { title: 'テストシリーズ' } });
    await db.content.update({
      where: { id: contentId },
      data: { seriesId: series.id }
    });

    // 同じシリーズの別コンテンツを作成
    const sibling = await db.content.create({
      data: {
        title: '関連作品',
        contentTypeId: 'video',
        maturityRatingId: 'all',
        seriesId: series.id
      }
    });
    const publisher = await db.publisher.findFirst({ where: { name: 'テスト出版社' } });
    await db.contentPurchase.create({
      data: { contentId: sibling.id, publisherId: publisher!.id }
    });

    const res = await request(app).get(`/api/contents/${contentId}`);
    // 棚として並べるので今開いている巻も含まれる（自分がシリーズのどこにいるか分かる）
    const ids = res.body.relatedSeries.map((r: { id: number }) => r.id);
    expect(ids).toContain(contentId);
    expect(ids).toContain(sibling.id);
    const item = res.body.relatedSeries.find((r: { id: number }) => r.id === sibling.id);
    expect(item.title).toBe('関連作品');
    expect(item).toHaveProperty('thumbnailUrl');
    expect(item.contentTypeId).toBe('video');
  });

  // 並び順が無いと SQLite の返す順（実質 id 順）になり、巻数がばらばらに並ぶ。
  // nulls: 'last' は「巻数未設定が1巻より前に出ない」ため
  it('relatedSeries は巻数順に並び、巻数未設定は末尾へ回る', async () => {
    const series = await db.series.create({ data: { title: '巻数順の検証' } });
    await db.content.update({ where: { id: contentId }, data: { seriesId: series.id } });

    // わざと巻数と逆の順で作る（id 順に並ぶ実装なら 3 → 未設定 → 1 になる）
    for (const [title, volNumber] of [
      ['第3巻', 3],
      ['巻数なし', null],
      ['第1巻', 1]
    ] as [string, number | null][]) {
      await db.content.create({
        data: {
          title,
          contentTypeId: 'video',
          maturityRatingId: 'all',
          seriesId: series.id,
          volNumber
        }
      });
    }

    const res = await request(app).get(`/api/contents/${contentId}`);
    // 今開いている巻（volNumber 未設定）も含まれるので、巻数なしは2件
    expect(res.body.relatedSeries.map((r: { title: string }) => r.title).slice(0, 2)).toEqual([
      '第1巻',
      '第3巻'
    ]);
    expect(res.body.relatedSeries.map((r: { title: string }) => r.title).slice(2)).toContain(
      '巻数なし'
    );
  });

  // バリアント（子）は作品としては親と同じもの。兄弟一覧に混ぜると同じ作品が二重に出る
  it('同じシリーズでもバリアント（子）は relatedSeries に混ざらない', async () => {
    const series = await db.series.create({ data: { title: 'バリアント除外の検証' } });
    await db.content.update({ where: { id: contentId }, data: { seriesId: series.id } });

    const parent = await db.content.create({
      data: {
        title: '兄弟作品',
        contentTypeId: 'video',
        maturityRatingId: 'all',
        seriesId: series.id
      }
    });
    await db.content.create({
      data: {
        title: '兄弟作品のバリアント',
        contentTypeId: 'video',
        maturityRatingId: 'all',
        seriesId: series.id,
        parentContentId: parent.id
      }
    });

    const res = await request(app).get(`/api/contents/${contentId}`);
    const titles = res.body.relatedSeries.map((r: { title: string }) => r.title);
    expect(titles).toContain('兄弟作品');
    expect(titles).not.toContain('兄弟作品のバリアント');
  });

  // 「同じシリーズの作品」は棚として使うので、どの巻をどこまで読んだかが一覧で要る。
  // 巻数は resolveSeries（読了オーバーレイと共用）由来、進捗は detail 側だけで足している
  describe('relatedSeries の巻数と進捗', () => {
    /** シリーズを作って現在のコンテンツに紐付け、兄弟を1件足すところまでをまとめる */
    async function createSibling(
      seriesTitle: string,
      data: { title: string; volNumber?: number | null }
    ) {
      const series = await db.series.create({ data: { title: seriesTitle } });
      await db.content.update({ where: { id: contentId }, data: { seriesId: series.id } });
      return db.content.create({
        data: {
          title: data.title,
          contentTypeId: 'video',
          maturityRatingId: 'all',
          seriesId: series.id,
          volNumber: data.volNumber ?? null
        }
      });
    }

    /** 尺 100ms × 2 ファイル。合計 200ms を基準に % を検算できるようにする */
    async function addTwoFiles(siblingId: number) {
      await db.contentFile.createMany({
        data: [
          { contentId: siblingId, fileIndex: 0, fileName: 'a.mkv', length: 100 },
          { contentId: siblingId, fileIndex: 1, fileName: 'b.mkv', length: 100 }
        ]
      });
    }

    // volNumber は Float?。1.5 巻を整数へ丸めると別の巻を指してしまう
    it('巻数（小数を含む）と進捗率を返す', async () => {
      const sibling = await createSibling('進捗の検証', { title: '第1.5巻', volNumber: 1.5 });
      await addTwoFiles(sibling.id);
      await db.contentProgress.create({
        data: { userId: TEST_USER_ID, contentId: sibling.id, fileIndex: 0, position: 50 }
      });

      const res = await request(app).get(`/api/contents/${contentId}`);
      const item = res.body.relatedSeries.find((r: { id: number }) => r.id === sibling.id);
      expect(item.volNumber).toBe(1.5);
      // 全長 200ms のうち 50ms 済み
      expect(item.progressPercent).toBe(25);
      expect(item.isCompleted).toBe(false);
    });

    it('全ファイル読了の兄弟は isCompleted が true になる', async () => {
      const sibling = await createSibling('読了の検証', { title: '読了済み', volNumber: 1 });
      await addTwoFiles(sibling.id);
      await db.contentProgress.createMany({
        data: [
          {
            userId: TEST_USER_ID,
            contentId: sibling.id,
            fileIndex: 0,
            position: 100,
            isFinished: true
          },
          {
            userId: TEST_USER_ID,
            contentId: sibling.id,
            fileIndex: 1,
            position: 100,
            isFinished: true
          }
        ]
      });

      const res = await request(app).get(`/api/contents/${contentId}`);
      const item = res.body.relatedSeries.find((r: { id: number }) => r.id === sibling.id);
      expect(item.progressPercent).toBe(100);
      expect(item.isCompleted).toBe(true);
    });

    // ファイル未登録は「率を確定できない」ケース。棚では全巻の同じ位置にバーが要るので 0% に潰す
    it('ファイルも進捗も無い兄弟は 0% / 未完了で返る', async () => {
      await createSibling('未確定の検証', { title: 'ファイル無し' });

      const res = await request(app).get(`/api/contents/${contentId}`);
      expect(res.body.relatedSeries[0].volNumber).toBeNull();
      expect(res.body.relatedSeries[0].progressPercent).toBe(0);
      expect(res.body.relatedSeries[0].isCompleted).toBe(false);
    });

    // 進捗はユーザーごとに独立している。where: { userId } が抜けると他人の既読が自分に見える
    it('他ユーザーの進捗は混ざらない', async () => {
      const otherUserId = await ensureTestUser(db, 'other-user-fixture');
      const sibling = await createSibling('ユーザー分離の検証', { title: '他人が読んだ巻' });
      await addTwoFiles(sibling.id);
      await db.contentProgress.createMany({
        data: [
          {
            userId: otherUserId,
            contentId: sibling.id,
            fileIndex: 0,
            position: 100,
            isFinished: true
          },
          {
            userId: otherUserId,
            contentId: sibling.id,
            fileIndex: 1,
            position: 100,
            isFinished: true
          }
        ]
      });

      const res = await request(app).get(`/api/contents/${contentId}`);
      expect(res.body.relatedSeries[0].progressPercent).toBe(0);
      expect(res.body.relatedSeries[0].isCompleted).toBe(false);
    });
  });

  it('サブスクリプション作品は作者 id を authorId で返す', async () => {
    const author = await db.creator.create({ data: { name: 'サブスク作者' } });
    const content = await db.content.create({
      data: { title: 'サブスク作品', contentTypeId: 'video', maturityRatingId: 'all' }
    });
    await db.contentSubscription.create({ data: { contentId: content.id, authorId: author.id } });

    const res = await request(app).get(`/api/contents/${content.id}`);
    expect(res.status).toBe(200);
    expect(res.body.authorName).toBe('サブスク作者');
    expect(res.body.authorId).toBe(author.id);
  });

  it('SNS 作品は作者 id を socialMediaAuthorId で返す', async () => {
    const author = await db.creator.create({ data: { name: 'SNS作者' } });
    const content = await db.content.create({
      data: { title: 'SNS作品', contentTypeId: 'video', maturityRatingId: 'all' }
    });
    await db.contentSocialMedia.create({ data: { contentId: content.id, authorId: author.id } });

    const res = await request(app).get(`/api/contents/${content.id}`);
    expect(res.status).toBe(200);
    expect(res.body.socialMediaAuthorName).toBe('SNS作者');
    expect(res.body.socialMediaAuthorId).toBe(author.id);
  });

  describe('variantGroup', () => {
    it('バリアントが無い場合は空配列を返す', async () => {
      const res = await request(app).get(`/api/contents/${contentId}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('variantGroup');
      expect(res.body.variantGroup).toEqual([]);
    });

    it('本体取得時: 本体+バリアントのグループ全メンバーを返す', async () => {
      const variant1 = await db.content.create({
        data: {
          title: 'テスト動画（修正版）',
          label: '修正版',
          contentTypeId: 'video',
          maturityRatingId: 'all',
          parentContentId: contentId
        }
      });
      const variant2 = await db.content.create({
        data: {
          title: 'テスト動画（高画質版）',
          label: null,
          contentTypeId: 'video',
          maturityRatingId: 'all',
          parentContentId: contentId
        }
      });

      const res = await request(app).get(`/api/contents/${contentId}`);
      expect(res.status).toBe(200);
      const group = res.body.variantGroup as Array<{
        id: number;
        title: string;
        label: string | null;
        contentTypeId: string;
        thumbnailUrl: string | null;
        isMain: boolean;
      }>;
      expect(group).toHaveLength(3);
      expect(group[0].id).toBe(contentId);
      expect(group[0].isMain).toBe(true);
      expect(group[1].id).toBe(variant1.id);
      expect(group[1].label).toBe('修正版');
      expect(group[1].isMain).toBe(false);
      expect(group[2].id).toBe(variant2.id);
      expect(group[2].label).toBeNull();
    });

    it('子（バリアント）取得時: 兄弟＋本体が含まれるグループを返す', async () => {
      const variant = await db.content.create({
        data: {
          title: 'テスト動画（修正版）',
          label: '修正版',
          contentTypeId: 'video',
          maturityRatingId: 'all',
          parentContentId: contentId
        }
      });

      const res = await request(app).get(`/api/contents/${variant.id}`);
      expect(res.status).toBe(200);
      const group = res.body.variantGroup as Array<{ id: number; isMain: boolean }>;
      expect(group).toHaveLength(2);
      expect(group[0].id).toBe(contentId);
      expect(group[0].isMain).toBe(true);
      expect(group[1].id).toBe(variant.id);
      expect(group[1].isMain).toBe(false);
    });

    it('soft-deleted なバリアントはグループから除外される', async () => {
      await db.content.create({
        data: {
          title: 'テスト動画（削除済み）',
          label: '削除版',
          contentTypeId: 'video',
          maturityRatingId: 'all',
          parentContentId: contentId,
          deletedAt: new Date()
        }
      });

      const res = await request(app).get(`/api/contents/${contentId}`);
      expect(res.status).toBe(200);
      expect(res.body.variantGroup).toEqual([]);
    });

    describe('ページ数とファイル', () => {
      const makeManga = async (title: string, parentContentId: number | null, rating = 'all') => {
        const c = await db.content.create({
          data: {
            title,
            contentTypeId: 'manga',
            maturityRatingId: rating,
            path: `manga/${title}.cbz`,
            parentContentId
          }
        });
        return c;
      };

      beforeEach(async () => {
        await db.contentType.upsert({
          where: { id: 'manga' },
          create: { id: 'manga', name: 'マンガ' },
          update: {}
        });
        await db.maturityRating.upsert({
          where: { id: 'r18' },
          create: { id: 'r18', name: 'R18' },
          update: {}
        });
      });

      it('本体とバリアントの各メンバーに totalPages と files を載せる', async () => {
        const main = await makeManga('本体', null);
        const v = await makeManga('版', main.id);
        await db.contentFile.createMany({
          data: [
            {
              contentId: main.id,
              fileIndex: 0,
              fileName: 'a.cbz',
              originalName: 'A.cbz',
              length: 12
            },
            { contentId: v.id, fileIndex: 0, fileName: 'b.cbz', length: 7 }
          ]
        });

        const res = await request(app).get(`/api/contents/${v.id}`);
        const group = res.body.variantGroup as Array<{
          id: number;
          totalPages: number;
          files: { fileIndex: number; fileName: string | null; originalName: string | null }[];
        }>;
        expect(group.map((m) => m.id)).toEqual([main.id, v.id]);
        expect(group[0].totalPages).toBe(12);
        expect(group[0].files).toEqual([
          { fileIndex: 0, fileName: 'a.cbz', originalName: 'A.cbz' }
        ]);
        expect(group[1].totalPages).toBe(7);
        expect(group[1].files).toEqual([{ fileIndex: 0, fileName: 'b.cbz', originalName: null }]);
      });

      it('ファイルの無いメンバーは totalPages 0・files 空', async () => {
        const main = await makeManga('本体', null);
        await makeManga('版', main.id);
        const res = await request(app).get(`/api/contents/${main.id}`);
        expect(res.body.variantGroup[1]).toMatchObject({ totalPages: 0, files: [] });
      });

      it('視聴制限で見えないバリアントのページ数は返さない', async () => {
        const main = await makeManga('本体', null);
        const hidden = await makeManga('隠し', main.id, 'r18');
        await db.contentFile.create({
          data: { contentId: hidden.id, fileIndex: 0, fileName: 'h.cbz', length: 99 }
        });
        const restricted = express();
        restricted.use(express.json());
        restricted.use(
          stubAuth({ role: 'user', allowedMaturityIds: ['all'], allowUnrated: false })
        );
        restricted.use('/api', createContentsRouter(db, '/tmp/test-data'));

        const res = await request(restricted).get(`/api/contents/${main.id}`);
        expect(res.status).toBe(200);
        expect(res.body.variantGroup.map((m: { id: number }) => m.id)).toEqual([main.id]);
        expect(JSON.stringify(res.body.variantGroup)).not.toContain('h.cbz');
      });

      it('視聴制限で見えないバリアントは childVariants にも載せない', async () => {
        const main = await makeManga('本体', null);
        const hidden = await makeManga('隠し', main.id, 'r18');
        const shown = await makeManga('見える版', main.id);
        await db.contentFile.create({
          data: { contentId: hidden.id, fileIndex: 0, fileName: 'h.cbz', length: 99 }
        });
        const restricted = express();
        restricted.use(express.json());
        restricted.use(
          stubAuth({ role: 'user', allowedMaturityIds: ['all'], allowUnrated: false })
        );
        restricted.use('/api', createContentsRouter(db, '/tmp/test-data'));

        const res = await request(restricted).get(`/api/contents/${main.id}`);
        expect(res.status).toBe(200);
        expect(res.body.childVariants.map((v: { id: number }) => v.id)).toEqual([shown.id]);
        expect(JSON.stringify(res.body)).not.toContain('h.cbz');
        expect(JSON.stringify(res.body)).not.toContain('隠し');
      });
    });
  });
});

describe('GET /api/contents/:id — 価格記録の採録紐付け', () => {
  afterEach(async () => {
    await db.collectedMetadata.deleteMany();
    await db.platform.deleteMany();
  });

  it('採録から取り込んだ価格記録は collected.title を返す', async () => {
    const record = await db.priceRecord.create({
      data: { contentId, priceType: 'paid', price: 980, currency: 'JPY', baseAmount: 980 }
    });
    const platform = await db.platform.create({ data: { name: '採録元サイト', type: 'purchase' } });
    await db.collectedMetadata.create({
      data: {
        platformId: platform.id,
        externalId: 'EX-100',
        url: 'https://example.com/item/EX-100',
        payload: '{}',
        moduleVersion: 1,
        collectedAt: new Date('2026-01-01T00:00:00Z'),
        title: '採録タイトル',
        priceRecordId: record.id
      }
    });

    const res = await request(app).get(`/api/contents/${contentId}`);

    expect(res.status).toBe(200);
    expect(res.body.priceRecords[0].collected.title).toBe('採録タイトル');
  });
});
