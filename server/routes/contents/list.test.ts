// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import path from 'path';
import { createContentsRouter } from '../contents';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';

const testDbPath = path.resolve(__dirname, '../../../prisma/test21.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createContentsRouter(db, '/tmp/test-data'));

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  await db.contentList.deleteMany();
  await db.priceRecord.deleteMany();
  await db.contentSubscription.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.content.deleteMany();
  await db.tagAlias.deleteMany();
  await db.tag.deleteMany();
  // 別名検索テスト（キーワード検索で別名もヒットさせる）が作る行。子（別名表）を先に消す
  await db.publisherAlias.deleteMany();
  await db.seriesAlias.deleteMany();
  await db.creatorAlias.deleteMany();
  await db.publisher.deleteMany();
  await db.series.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'audio' },
    create: { id: 'audio', name: '音声' },
    update: {}
  });
  await db.maturityRating.upsert({
    where: { id: 'all' },
    create: { id: 'all', name: '全年齢' },
    update: {}
  });
  await db.creatorType.upsert({
    where: { id: 'author' },
    create: { id: 'author', name: '作者' },
    update: {}
  });
});

afterEach(async () => {
  await db.contentList.deleteMany();
  await db.priceRecord.deleteMany();
  await db.contentSubscription.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.content.deleteMany();
  await db.tagAlias.deleteMany();
  await db.tag.deleteMany();
  await db.publisherAlias.deleteMany();
  await db.seriesAlias.deleteMany();
  await db.creatorAlias.deleteMany();
  await db.publisher.deleteMany();
  await db.series.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany();
});

describe('GET /api/contents', () => {
  it('統合で消えたプラットフォームの pid= で引くと、統合先の作品が出る', async () => {
    const to = await db.platform.create({ data: { name: `統合先-${Math.random()}` } });
    const goneId = 987654;
    await db.platformRedirect.create({
      data: { fromPlatformId: goneId, fromName: '旧', toPlatformId: to.id }
    });
    try {
      await db.content.create({
        data: { title: '統合先の作品', contentTypeId: 'manga', platformId: to.id }
      });
      const res = await request(app).get(`/api/contents?pid=${goneId}`);
      expect(res.status).toBe(200);
      expect(res.body.items.map((c: { title: string }) => c.title)).toEqual(['統合先の作品']);
    } finally {
      await db.content.deleteMany({ where: { platformId: to.id } });
      await db.platform.delete({ where: { id: to.id } });
    }
  });

  it('紹介文（description）は一覧の応答に入らない（長文で一覧が太るため）', async () => {
    const content = await db.content.create({
      data: { title: '紹介文あり', contentTypeId: 'manga', description: '長い紹介文' }
    });
    const res = await request(app).get('/api/contents');
    const item = res.body.items.find((i: { id: number }) => i.id === content.id);
    expect(item).toBeDefined();
    expect(item).not.toHaveProperty('description');
  });

  it('paid PriceRecord がある場合、price と currency がレスポンスに含まれる', async () => {
    const publisher = await db.publisher.create({ data: { name: 'テスト社' } });
    const content = await db.content.create({
      data: { title: '買い切り作品', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    await db.contentPurchase.create({ data: { contentId: content.id, publisherId: publisher.id } });
    await db.priceRecord.create({
      data: {
        contentId: content.id,
        priceType: 'paid',
        price: '1980.00',
        currency: 'JPY',
        baseCurrency: 'JPY',
        acquiredAt: new Date('2024-06-01')
      }
    });

    const res = await request(app).get('/api/contents');
    expect(res.status).toBe(200);
    const item = res.body.items.find((i: { id: number }) => i.id === content.id);
    expect(item.price).toBeCloseTo(1980);
    expect(item.currency).toBe('JPY');
    expect(item.purchaseDate).toBeTruthy();
  });

  it('PriceRecord がない場合 price が null', async () => {
    const publisher = await db.publisher.create({ data: { name: 'テスト社2' } });
    const content = await db.content.create({
      data: { title: '価格なし', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    await db.contentPurchase.create({ data: { contentId: content.id, publisherId: publisher.id } });

    const res = await request(app).get('/api/contents');
    const item = res.body.items.find((i: { id: number }) => i.id === content.id);
    expect(item.price).toBeNull();
  });

  it('subscriptionTier がサブスクプラン名として返る', async () => {
    const author = await db.creator.create({ data: { name: 'テスト作者' } });
    const plan = await db.subscriptionPlan.create({
      data: { name: 'プレミアム', tier: 1, authorId: author.id }
    });
    const content = await db.content.create({
      data: { title: 'サブスク作品', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    await db.contentSubscription.create({
      data: { contentId: content.id, authorId: author.id, planId: plan.id }
    });

    const res = await request(app).get('/api/contents');
    const item = res.body.items.find((i: { id: number }) => i.id === content.id);
    expect(item.subscriptionTier).toBe('プレミアム');
  });
});

describe('GET /api/contents?searchQuery=（別名でもヒットする）', () => {
  it('出版社の別名で検索すると、その出版社の作品がヒットする', async () => {
    const publisher = await db.publisher.create({ data: { name: '出版社の本名' } });
    await db.publisherAlias.create({
      data: { name: '出版社の旧名', publisherId: publisher.id }
    });
    const content = await db.content.create({
      data: { title: '無関係な題名A', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    await db.contentPurchase.create({ data: { contentId: content.id, publisherId: publisher.id } });

    const res = await request(app).get('/api/contents?searchQuery=出版社の旧名');

    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { id: number }) => i.id)).toContain(content.id);
  });

  it('シリーズの別名で検索すると、そのシリーズの作品がヒットする', async () => {
    const series = await db.series.create({ data: { title: 'シリーズの本題' } });
    await db.seriesAlias.create({ data: { name: 'シリーズの旧題', seriesId: series.id } });
    const content = await db.content.create({
      data: {
        title: '無関係な題名B',
        contentTypeId: 'manga',
        maturityRatingId: 'all',
        seriesId: series.id
      }
    });

    const res = await request(app).get('/api/contents?searchQuery=シリーズの旧題');

    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { id: number }) => i.id)).toContain(content.id);
  });

  it('クリエイターの別名で検索すると、そのクリエイターの作品がヒットする', async () => {
    const creator = await db.creator.create({ data: { name: 'クリエイターの本名' } });
    await db.creatorAlias.create({ data: { name: 'ペンネーム', creatorId: creator.id } });
    const content = await db.content.create({
      data: { title: '無関係な題名C', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    await db.contentCreatorAssignment.create({
      data: { contentId: content.id, creatorId: creator.id, creatorTypeId: 'author' }
    });

    const res = await request(app).get('/api/contents?searchQuery=ペンネーム');

    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { id: number }) => i.id)).toContain(content.id);
  });
});

// かな（ひらがな⇄カタカナ）を区別せずに当てる。キー列は create 時に自動で埋まる
describe('GET /api/contents?searchQuery=（かな対応）', () => {
  const idsOf = (body: { items: { id: number }[] }) => body.items.map((i) => i.id);
  const search = (q: string) =>
    request(app).get(`/api/contents?searchQuery=${encodeURIComponent(q)}`);
  const make = (title: string) =>
    db.content.create({ data: { title, contentTypeId: 'manga', maturityRatingId: 'all' } });

  it('ひらがなで検索するとカタカナのタイトルの作品が当たる（count も同じ件数）', async () => {
    const hit = await make('サイバーパンク');
    await make('無関係な題名');

    const res = await search('さいばー');
    expect(res.status).toBe(200);
    expect(idsOf(res.body)).toEqual([hit.id]);

    const count = await request(app).get(
      `/api/contents/count?searchQuery=${encodeURIComponent('さいばー')}`
    );
    expect(count.status).toBe(200);
    expect(count.body.count).toBe(1);
  });

  it('ひらがなで検索するとカタカナのクリエイター別名の作品が当たる', async () => {
    const creator = await db.creator.create({ data: { name: '本名' } });
    await db.creatorAlias.create({ data: { name: 'ペンネーム', creatorId: creator.id } });
    const content = await make('題名F');
    await db.contentCreatorAssignment.create({
      data: { contentId: content.id, creatorId: creator.id, creatorTypeId: 'author' }
    });

    const res = await search('ぺんねーむ');
    expect(idsOf(res.body)).toEqual([content.id]);
  });

  it('ひらがなで検索するとカタカナのタグ名の作品が当たる', async () => {
    const tag = await db.tag.create({ data: { title: 'ファンタジー' } });
    const content = await make('題名G');
    await db.contentTagAssignment.create({ data: { contentId: content.id, tagId: tag.id } });

    const res = await search('ふぁんたじー');
    expect(idsOf(res.body)).toEqual([content.id]);
  });

  it('ひらがなで検索すると、読みがカタカナのサークルの作品が当たる（count も同じ件数）', async () => {
    const publisher = await db.publisher.create({
      data: { name: 'Circle Reading', nameReading: 'カタカナ' }
    });
    const other = await db.publisher.create({
      data: { name: 'Other Circle', nameReading: 'ハズレ' }
    });
    const hit = await make('読み検索の作品');
    const miss = await make('読み検索の別作品');
    await db.contentPurchase.create({ data: { contentId: hit.id, publisherId: publisher.id } });
    await db.contentPurchase.create({ data: { contentId: miss.id, publisherId: other.id } });

    const res = await search('かたか');
    expect(res.status).toBe(200);
    expect(idsOf(res.body)).toEqual([hit.id]);

    const count = await request(app).get(
      `/api/contents/count?searchQuery=${encodeURIComponent('かたか')}`
    );
    expect(count.body.count).toBe(1);
  });
});

// サブスク・SNS 作品の作者は付与ではなく authorId で持つ（buildCreatorScope と同じ 2 系統）
describe('GET /api/contents?searchQuery=（サブスク・SNS 作品の作者）', () => {
  it('サブスク作品は作者の名前でも別名でもヒットする', async () => {
    const author = await db.creator.create({ data: { name: 'サブスク作者' } });
    await db.creatorAlias.create({ data: { name: 'サブスク旧名義', creatorId: author.id } });
    const content = await db.content.create({
      data: { title: '無関係な題名D', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    await db.contentSubscription.create({ data: { contentId: content.id, authorId: author.id } });

    for (const q of ['サブスク作者', 'サブスク旧名義']) {
      const res = await request(app).get(`/api/contents?searchQuery=${encodeURIComponent(q)}`);
      expect(res.status).toBe(200);
      expect(res.body.items.map((i: { id: number }) => i.id)).toContain(content.id);
    }
  });

  it('SNS 作品は作者の名前でも別名でもヒットする', async () => {
    const author = await db.creator.create({ data: { name: 'SNS作者' } });
    await db.creatorAlias.create({ data: { name: 'SNS旧名義', creatorId: author.id } });
    const content = await db.content.create({
      data: { title: '無関係な題名E', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    await db.contentSocialMedia.create({ data: { contentId: content.id, authorId: author.id } });

    for (const q of ['SNS作者', 'SNS旧名義']) {
      const res = await request(app).get(`/api/contents?searchQuery=${encodeURIComponent(q)}`);
      expect(res.status).toBe(200);
      expect(res.body.items.map((i: { id: number }) => i.id)).toContain(content.id);
    }
  });
});

describe('GET /api/contents?pt=（作品の種類で絞る）', () => {
  // 作品の種類はプラットフォーム種別でなく詳細行で決まる。
  // サブスク種別のプラットフォーム（Patreon 等）上の買い切りは「購入」に出る
  it('サブスク種別のプラットフォーム上の購入作品は pt=purchase に出て pt=subscription に出ない', async () => {
    const platform = await db.platform.create({
      data: { name: `サブスク系-${Math.random()}`, type: 'subscription' }
    });
    try {
      const content = await db.content.create({
        data: {
          title: 'サブスク系サイトの買い切り',
          contentTypeId: 'manga',
          maturityRatingId: 'all',
          platformId: platform.id
        }
      });
      const publisher = await db.publisher.create({ data: { name: 'pt テスト社' } });
      await db.contentPurchase.create({
        data: { contentId: content.id, publisherId: publisher.id }
      });

      const ids = async (pt: string) => {
        const res = await request(app).get(`/api/contents?pt=${pt}`);
        expect(res.status).toBe(200);
        return res.body.items.map((i: { id: number }) => i.id);
      };
      expect(await ids('purchase')).toContain(content.id);
      expect(await ids('subscription')).not.toContain(content.id);
      expect(await ids('social_media')).not.toContain(content.id);
      expect(await ids('purchase,subscription')).toContain(content.id);

      // pid との組み合わせは AND
      const withPid = await request(app).get(`/api/contents?pt=subscription&pid=${platform.id}`);
      expect(withPid.body.items.map((i: { id: number }) => i.id)).not.toContain(content.id);
    } finally {
      await db.content.deleteMany({ where: { platformId: platform.id } });
      await db.platform.delete({ where: { id: platform.id } });
    }
  });
});

describe('GET /api/contents?list=', () => {
  const OTHER_USER_ID = 'list-filter-other-user';

  /** 別ユーザーとして同じルータを叩くアプリ。共有リストの閲覧可否の検証に使う */
  const otherApp = express();
  otherApp.use(express.json());
  otherApp.use(stubAuth({ id: OTHER_USER_ID, role: 'user' }));
  otherApp.use('/api', createContentsRouter(db, '/tmp/test-data'));

  async function createContent(title: string) {
    return db.content.create({
      data: { title, contentTypeId: 'manga', maturityRatingId: 'all' }
    });
  }

  async function createList(userId: string, name: string, isShared = false) {
    return db.contentList.create({ data: { userId, name, isShared } });
  }

  it('リストに入っている作品だけを返す', async () => {
    const inList = await createContent('リスト内');
    await createContent('リスト外');
    const list = await createList(TEST_USER_ID, 'マイリスト');
    await db.contentListItem.create({ data: { listId: list.id, contentId: inList.id } });

    const res = await request(app).get(`/api/contents?list=${list.id}`);

    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { id: number }) => i.id)).toEqual([inList.id]);
    expect(res.body.totalCount).toBe(1);
  });

  it('/contents/count もリストで絞り込まれる', async () => {
    const inList = await createContent('カウント対象');
    await createContent('カウント対象外');
    const list = await createList(TEST_USER_ID, 'カウント用');
    await db.contentListItem.create({ data: { listId: list.id, contentId: inList.id } });

    const res = await request(app).get(`/api/contents/count?list=${list.id}`);
    expect(res.body.count).toBe(1);
  });

  it('他フィルタと併用できる', async () => {
    const target = await createContent('併用対象');
    const other = await createContent('別タイプ');
    await db.contentType.upsert({
      where: { id: 'novel' },
      create: { id: 'novel', name: '小説' },
      update: {}
    });
    await db.content.update({ where: { id: other.id }, data: { contentTypeId: 'novel' } });

    const list = await createList(TEST_USER_ID, '併用');
    await db.contentListItem.createMany({
      data: [
        { listId: list.id, contentId: target.id },
        { listId: list.id, contentId: other.id }
      ]
    });

    const res = await request(app).get(`/api/contents?list=${list.id}&ct=manga`);
    expect(res.body.items.map((i: { id: number }) => i.id)).toEqual([target.id]);
  });

  it('論理削除された作品はリストに残っていても出ない', async () => {
    const content = await createContent('削除済み');
    const list = await createList(TEST_USER_ID, '削除テスト');
    await db.contentListItem.create({ data: { listId: list.id, contentId: content.id } });
    await db.content.update({ where: { id: content.id }, data: { deletedAt: new Date() } });

    const res = await request(app).get(`/api/contents?list=${list.id}`);
    expect(res.body.items).toEqual([]);

    // ゴミ箱表示なら出る（項目は消していないため復元で戻る）
    const trash = await request(app).get(`/api/contents?list=${list.id}&trash=true`);
    expect(trash.body.items.map((i: { id: number }) => i.id)).toEqual([content.id]);
  });

  // 共有リストは owner が入れた項目を見せる必要があるため、絞り込みで userId を見てはいけない
  it('他ユーザーの共有リストは owner が入れた項目が見える', async () => {
    const content = await createContent('共有作品');
    const list = await createList(TEST_USER_ID, '共有リスト', true);
    await db.contentListItem.create({ data: { listId: list.id, contentId: content.id } });

    const res = await request(otherApp).get(`/api/contents?list=${list.id}`);
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { id: number }) => i.id)).toEqual([content.id]);
  });

  it('他ユーザーの非共有リストは 404（中身が漏れない）', async () => {
    const content = await createContent('非共有作品');
    const list = await createList(TEST_USER_ID, '非共有リスト', false);
    await db.contentListItem.create({ data: { listId: list.id, contentId: content.id } });

    const res = await request(otherApp).get(`/api/contents?list=${list.id}`);
    expect(res.status).toBe(404);
  });

  it('存在しないリスト id は 404', async () => {
    const res = await request(app).get('/api/contents?list=999999');
    expect(res.status).toBe(404);
  });

  it('list が数値でなければ 400', async () => {
    const res = await request(app).get('/api/contents?list=abc');
    expect(res.status).toBe(400);
  });
});

describe('GET /api/contents?sort=listOrder', () => {
  async function seedOrderedList() {
    const first = await db.content.create({
      data: { title: '先に追加', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    const second = await db.content.create({
      data: { title: '後に追加', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    const list = await db.contentList.create({ data: { userId: TEST_USER_ID, name: '順序' } });
    // createdAt を明示して順序を確定させる（同一トランザクション内だと同時刻になり得る）
    await db.contentListItem.create({
      data: { listId: list.id, contentId: first.id, createdAt: new Date('2024-01-01') }
    });
    await db.contentListItem.create({
      data: { listId: list.id, contentId: second.id, createdAt: new Date('2024-06-01') }
    });
    return { list, first, second };
  }

  it('desc は新しく追加した順', async () => {
    const { list, first, second } = await seedOrderedList();

    const res = await request(app).get(`/api/contents?list=${list.id}&sort=listOrder:desc`);
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { id: number }) => i.id)).toEqual([second.id, first.id]);
  });

  it('asc は古く追加した順', async () => {
    const { list, first, second } = await seedOrderedList();

    const res = await request(app).get(`/api/contents?list=${list.id}&sort=listOrder:asc`);
    expect(res.body.items.map((i: { id: number }) => i.id)).toEqual([first.id, second.id]);
  });

  it('totalCount とページングが効く', async () => {
    const { list, second } = await seedOrderedList();

    const res = await request(app).get(
      `/api/contents?list=${list.id}&sort=listOrder:desc&page=1&pageSize=1`
    );
    expect(res.body.totalCount).toBe(2);
    expect(res.body.totalPages).toBe(2);
    expect(res.body.items.map((i: { id: number }) => i.id)).toEqual([second.id]);
  });

  it('他フィルタと併用しても listOrder で並ぶ', async () => {
    const { list, first, second } = await seedOrderedList();

    const res = await request(app).get(`/api/contents?list=${list.id}&sort=listOrder:asc&ct=manga`);
    expect(res.body.items.map((i: { id: number }) => i.id)).toEqual([first.id, second.id]);
  });

  // list 未指定で listOrder が来ても壊れず既定ソートに落ちる
  it('list 未指定なら既定ソート（id:desc）に落ちる', async () => {
    const a = await db.content.create({
      data: { title: 'A', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    const b = await db.content.create({
      data: { title: 'B', contentTypeId: 'manga', maturityRatingId: 'all' }
    });

    const res = await request(app).get('/api/contents?sort=listOrder:asc');
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { id: number }) => i.id)).toEqual([b.id, a.id]);
  });
});

// buildDateRangeFilter が組む where を**実際に Prisma へ通す**ための統合ケース。
// priceRecords は to-many なので some/every/none が要る。単体テストは形しか見ないため
// some を落としても気付けず、実行時に validation error（500）になっていた
describe('GET /api/contents?pdfrom/pdto（取得日レンジ）', () => {
  /** 取得日つきの購入作品を1件作る */
  async function createAcquired(title: string, acquiredAt: string, acquiredTimeKnown = true) {
    const content = await db.content.create({
      data: { title, contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    await db.priceRecord.create({
      data: {
        contentId: content.id,
        priceType: 'paid',
        price: '1000.00',
        currency: 'JPY',
        baseCurrency: 'JPY',
        acquiredAt: new Date(acquiredAt),
        acquiredTimeKnown
      }
    });
    return content;
  }

  async function seedAcquisitions() {
    const jan = await createAcquired('1月に取得', '2024-01-15');
    const jun = await createAcquired('6月に取得', '2024-06-15');
    const dec = await createAcquired('12月に取得', '2024-12-15');
    // 取得記録が1件も無い作品はレンジ指定時にヒットしてはいけない
    const none = await db.content.create({
      data: { title: '取得記録なし', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    return { jan, jun, dec, none };
  }

  it('pdfrom + pdto でレンジ内に取得した作品だけ返る', async () => {
    const { jun } = await seedAcquisitions();

    const res = await request(app).get('/api/contents?pdfrom=2024-06-01&pdto=2024-06-30');

    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { id: number }) => i.id)).toEqual([jun.id]);
  });

  it('pdfrom のみなら以降に取得した作品が返る（/contents/count も同じ where）', async () => {
    const { jun, dec } = await seedAcquisitions();

    const res = await request(app).get('/api/contents?pdfrom=2024-06-01');
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { id: number }) => i.id).sort()).toEqual([jun.id, dec.id].sort());

    const count = await request(app).get('/api/contents/count?pdfrom=2024-06-01');
    expect(count.status).toBe(200);
    expect(count.body.count).toBe(2);
  });

  // 以前は lte 終了日の UTC 0 時で比べており、終了日に時刻つきで買った作品が漏れていた
  it('時刻ありの購入は終了日の分も入る（境目なしなら UTC の日で比べる）', async () => {
    const lastDay = await createAcquired('6/30 の昼に購入', '2024-06-30T12:00:00.000Z');
    const res = await request(app).get('/api/contents?pdfrom=2024-06-01&pdto=2024-06-30');
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { id: number }) => i.id)).toContain(lastDay.id);
  });

  // 画面は端末のタイムゾーンでの日の境目を pdfromAt / pdtoAt で添える（ここでは日本時間）
  it('時刻ありの購入は添えられた境目で比べ、時刻不明は暦の日付で比べる', async () => {
    const jun1Jst = await createAcquired('日本時間 6/1 01:00', '2024-05-31T16:00:00.000Z');
    const jul1Jst = await createAcquired('日本時間 7/1 05:00', '2024-06-30T20:00:00.000Z');
    const jun30Day = await createAcquired('6/30（時刻不明）', '2024-06-30', false);
    const may31Day = await createAcquired('5/31（時刻不明）', '2024-05-31', false);

    const res = await request(app).get(
      '/api/contents?pdfrom=2024-06-01&pdto=2024-06-30' +
        '&pdfromAt=2024-05-31T15:00:00.000Z&pdtoAt=2024-06-30T15:00:00.000Z'
    );
    expect(res.status).toBe(200);
    const ids = res.body.items.map((i: { id: number }) => i.id);
    expect(ids).toContain(jun1Jst.id);
    expect(ids).toContain(jun30Day.id);
    expect(ids).not.toContain(jul1Jst.id);
    expect(ids).not.toContain(may31Day.id);
  });
});

// ゴミ箱は削除済みの一覧＝復元 / 完全削除の操作対象で、それらは admin 限定（writeGuard）。
// 一覧の GET は writeGuard を素通りするため、ここで塞がないと非 admin が URL 直打ちで覗ける
// （サイドバーの導線を隠しているだけでは防御にならない）
describe('GET /api/contents?trash=true の閲覧権限', () => {
  const userApp = express();
  userApp.use(express.json());
  userApp.use(stubAuth({ role: 'user' }));
  userApp.use('/api', createContentsRouter(db, '/tmp/test-data'));

  it('admin は取得できる', async () => {
    const content = await db.content.create({
      data: {
        title: '削除済み',
        contentTypeId: 'manga',
        maturityRatingId: 'all',
        deletedAt: new Date()
      }
    });
    const res = await request(app).get('/api/contents?trash=true');
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { id: number }) => i.id)).toEqual([content.id]);
  });

  it('user ロールは 403', async () => {
    const res = await request(userApp).get('/api/contents?trash=true');
    expect(res.status).toBe(403);
  });

  it('user ロールでも通常の一覧は取得できる', async () => {
    await db.content.create({
      data: { title: '生存', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    const res = await request(userApp).get('/api/contents');
    expect(res.status).toBe(200);
  });

  // count も同じ where を使うので、こちらだけ空いていると件数から中身を推測できる
  it('件数取得（/contents/count）も user ロールは 403', async () => {
    const res = await request(userApp).get('/api/contents/count?trash=true');
    expect(res.status).toBe(403);
  });
});

// Prisma の nulls 指定が SQLite で効くことを実 DB で固める（形のテストだけでは分からない）
describe('GET /api/contents?sort=releaseDate', () => {
  async function make(title: string, releaseDate: string, releasedAt: string | null) {
    await db.content.create({
      data: {
        title,
        contentTypeId: 'manga',
        releaseDate: new Date(releaseDate),
        releasedAt: releasedAt ? new Date(releasedAt) : null
      }
    });
  }

  beforeEach(async () => {
    await make('前日', '2023-10-16', null);
    await make('同日の夜', '2023-10-17', '2023-10-17T14:52:00Z');
    await make('同日の朝', '2023-10-17', '2023-10-17T00:10:00Z');
    await make('同日の時刻なし', '2023-10-17', null);
  });

  it('古い順: 同じ日は時刻なし → 朝 → 夜', async () => {
    const res = await request(app).get('/api/contents?sort=releaseDate:asc');
    expect(res.status).toBe(200);
    expect(res.body.items.map((c: { title: string }) => c.title)).toEqual([
      '前日',
      '同日の時刻なし',
      '同日の朝',
      '同日の夜'
    ]);
  });

  it('新しい順は古い順のちょうど逆', async () => {
    const res = await request(app).get('/api/contents?sort=releaseDate:desc');
    expect(res.body.items.map((c: { title: string }) => c.title)).toEqual([
      '同日の夜',
      '同日の朝',
      '同日の時刻なし',
      '前日'
    ]);
  });
});

describe('GET /api/contents（バリアントの進捗は自分のぶんだけ）', () => {
  const OTHER_USER_ID = 'variant-progress-other-user';

  it('他のユーザーだけが開いたバリアントは、variantGroup で未読のまま', async () => {
    await ensureTestUser(db, OTHER_USER_ID, 'user');
    const main = await db.content.create({
      data: { title: '本体', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    const variant = await db.content.create({
      data: {
        title: 'バリアント',
        contentTypeId: 'manga',
        maturityRatingId: 'all',
        parentContentId: main.id
      }
    });
    await db.contentProgress.create({
      data: { contentId: variant.id, userId: OTHER_USER_ID, fileIndex: 0, position: 5 }
    });

    const res = await request(app).get('/api/contents');

    const item = res.body.items.find((i: { id: number }) => i.id === main.id);
    const member = item.variantGroup.find((m: { id: number }) => m.id === variant.id);
    expect(member.lastReadFileIndex).toBeNull();
    expect(member.lastReadPosition).toBeNull();
  });
});
