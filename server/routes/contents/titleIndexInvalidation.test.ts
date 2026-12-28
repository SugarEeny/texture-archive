// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { createContentsCreateRouter } from './create';
import { createContentsDeleteRouter } from './delete';
import {
  getTitleIndex,
  resetTitleIndexCacheForTest
} from '../../helpers/titleCarryover/titleIndexCache';

const db = createTestDb('test96.db');
const PREFIX = '__title_index_invalidation_test__';

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createContentsCreateRouter(db));
app.use('/api', createContentsDeleteRouter(db, '/tmp/ta-test-data'));
app.use(errorHandler);

async function titlesInIndex(): Promise<string[]> {
  const index = await getTitleIndex(db);
  return index.rows.map((r) => r.title).filter((t) => t.startsWith(PREFIX));
}

beforeAll(async () => {
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'マンガ' },
    update: {}
  });
  await ensureTestUser(db);
});

beforeEach(async () => {
  await db.content.deleteMany({ where: { title: { startsWith: PREFIX } } });
  await db.publisher.deleteMany({ where: { name: { startsWith: PREFIX } } });
  resetTitleIndexCacheForTest();
});

afterAll(async () => {
  await db.content.deleteMany({ where: { title: { startsWith: PREFIX } } });
  await db.publisher.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await db.$disconnect();
});

describe('タイトル索引の無効化', () => {
  it('作品を登録した直後に索引へ現れる（1巻の直後に2巻を足せる）', async () => {
    // 先に索引を温めておく。無効化されなければ古いキャッシュが返り続ける
    expect(await titlesInIndex()).toEqual([]);

    await request(app)
      .post('/api/contents')
      .send({
        title: `${PREFIX}ダンジョン飯 1巻`,
        contentTypeId: 'manga',
        purchase: { publisher: { name: `${PREFIX}出版社` } }
      })
      .expect(201);

    expect(await titlesInIndex()).toEqual([`${PREFIX}ダンジョン飯 1巻`]);
  });

  it('作品をゴミ箱へ移した直後に索引から消える', async () => {
    const created = await db.content.create({
      data: { title: `${PREFIX}消える作品`, contentTypeId: 'manga' }
    });
    expect(await titlesInIndex()).toEqual([`${PREFIX}消える作品`]);

    await request(app).delete(`/api/contents/${created.id}`).expect(200);

    expect(await titlesInIndex()).toEqual([]);
  });
});
