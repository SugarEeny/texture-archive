// @vitest-environment node
import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../test/createTestApp';
import { createMasterDataRouter } from './masterData';

// 共有 test.db を使用する（書き込むテストは固有の名前で作り、自分の行だけを id で消す）
const db = createTestDb();

const app = express();
app.use(express.json());
app.use('/api', createMasterDataRouter(db));

afterAll(async () => {
  await db.$disconnect();
});

describe('GET /api/master-data', () => {
  it('200 を返し、全マスタデータのトップレベルキーを含む', async () => {
    const res = await request(app).get('/api/master-data');

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('contentTypes');
    expect(res.body).toHaveProperty('archiveTypes');
    expect(res.body).toHaveProperty('archiveTypeAssignments');
    expect(res.body).toHaveProperty('maturityRatings');
    expect(res.body).toHaveProperty('creatorTypes');
    expect(res.body).toHaveProperty('platforms');
    expect(res.body).toHaveProperty('creatorsWithId');
    // 名前だけの一覧（publishers / creators）は読み手が居なくなったので返さない。
    // 「(新規作成)」判定は別名付きの候補データ（/people-suggestions）で行う
    expect(res.body).not.toHaveProperty('publishers');
    expect(res.body).not.toHaveProperty('creators');
  });

  it('各キーが配列であり、creatorsWithId は { id, name } の配列', async () => {
    const res = await request(app).get('/api/master-data');

    expect(Array.isArray(res.body.contentTypes)).toBe(true);
    expect(Array.isArray(res.body.archiveTypes)).toBe(true);
    expect(Array.isArray(res.body.archiveTypeAssignments)).toBe(true);
    expect(Array.isArray(res.body.maturityRatings)).toBe(true);
    expect(Array.isArray(res.body.creatorTypes)).toBe(true);
    expect(Array.isArray(res.body.platforms)).toBe(true);
    expect(Array.isArray(res.body.creatorsWithId)).toBe(true);

    // creatorsWithId は { id, name, distinguishingText } の配列
    for (const c of res.body.creatorsWithId as Array<{
      id: unknown;
      name: unknown;
      distinguishingText: unknown;
    }>) {
      expect(typeof c.id).toBe('number');
      expect(typeof c.name).toBe('string');
      expect(c.distinguishingText === null || typeof c.distinguishingText === 'string').toBe(true);
    }
  });

  // 購読プラン・契約の作者選択に使う。名前で畳むと同名別人のうち 1 人しか選べなくなる
  it('creatorsWithId は同名別人を 1 人ずつ、区別用テキスト付きで返す', async () => {
    const name = `同名${Date.now()}${Math.floor(Math.random() * 10000)}`;
    const a = await db.creator.create({ data: { name, distinguishingText: 'イラストレーター' } });
    const b = await db.creator.create({ data: { name, distinguishingText: '声優' } });
    try {
      const res = await request(app).get('/api/master-data');
      const same = (
        res.body.creatorsWithId as { id: number; name: string; distinguishingText: string | null }[]
      ).filter((c) => c.name === name);
      expect(same).toEqual([
        { id: a.id, name, distinguishingText: 'イラストレーター' },
        { id: b.id, name, distinguishingText: '声優' }
      ]);
    } finally {
      await db.creator.deleteMany({ where: { id: { in: [a.id, b.id] } } });
    }
  });
});
