// @vitest-environment node
/**
 * 作者から買った購入作品（publisher なし・author あり）の一覧 / 詳細 DTO。
 * Content / Creator を deleteMany するため専用 numbered DB（test254）を使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createTestDb } from '../../test/createTestApp';
import { ensureTestUser, stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { createContentsRouter } from '../contents';
import { mapCreatorList } from '../../helpers/contentMapper/shared';

const db = createTestDb('test254.db');

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createContentsRouter(db, '/tmp/test-data'));
app.use(errorHandler);

let contentId = 0;
let authorId = 0;

beforeEach(async () => {
  await ensureTestUser(db);
  await db.contentPurchase.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.priceRecord.deleteMany();
  await db.content.deleteMany();
  await db.publisher.deleteMany();
  await db.creator.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  for (const [id, name] of [
    ['author', '作者'],
    ['illust', 'イラスト']
  ] as const) {
    await db.creatorType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  const creator = await db.creator.create({ data: { name: '個人作者' } });
  authorId = creator.id;
  const other = await db.creator.create({ data: { name: '絵師' } });
  const content = await db.content.create({ data: { title: '作者買い', contentTypeId: 'manga' } });
  contentId = content.id;
  await db.contentPurchase.create({ data: { contentId, authorId } });
  await db.contentCreatorAssignment.createMany({
    data: [
      { contentId, creatorId: authorId, creatorTypeId: 'author' },
      { contentId, creatorId: other.id, creatorTypeId: 'illust' }
    ]
  });
});

afterAll(async () => {
  await db.$disconnect();
});

describe('mapCreatorList', () => {
  const a = (id: number, type: string) => ({
    creator: { id, name: `c${id}` },
    creatorType: { id: type, name: type }
  });

  it('購入の作者の author ロールは主著者欄と重複するので一覧から隠す', () => {
    const list = mapCreatorList([a(1, 'author'), a(2, 'illust')] as never, null, null, 1);
    expect(list.map((c) => c.id)).toEqual([2]);
  });

  it('購入の作者が無ければ従来どおり（author ロールも残る）', () => {
    const list = mapCreatorList([a(1, 'author')] as never, null, null);
    expect(list.map((c) => c.id)).toEqual([1]);
  });
});

describe('GET /api/contents/:id（作者から買った作品）', () => {
  it('purchaseAuthorName / purchaseAuthorId を返し、サークルは空', async () => {
    const res = await request(app).get(`/api/contents/${contentId}`);
    expect(res.status).toBe(200);
    expect(res.body.platformType).toBe('purchase');
    expect(res.body.purchaseAuthorName).toBe('個人作者');
    expect(res.body.purchaseAuthorId).toBe(authorId);
    expect(res.body.publisherName).toBe('');
    expect(res.body.publisherId).toBeNull();
    expect(res.body.creatorList.map((c: { name: string }) => c.name)).toEqual(['絵師']);
  });
});

describe('GET /api/contents（作者から買った作品）', () => {
  it('一覧のカードにも purchaseAuthorName が載る', async () => {
    const res = await request(app).get('/api/contents');
    expect(res.status).toBe(200);
    const item = (res.body.items ?? res.body).find((c: { id: number }) => c.id === contentId);
    expect(item.purchaseAuthorName).toBe('個人作者');
    expect(item.publisherName).toBe('');
  });
});
