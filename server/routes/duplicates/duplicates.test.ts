// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { createDuplicatesRouter } from '../duplicates';
import { BackgroundTaskRegistry } from '../../helpers/backgroundTasks/taskRegistry';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';

// 母集団が DB 全体なので専用 numbered DB
const testDbPath = path.resolve(__dirname, '../../../prisma/test108.db');
const db = createDb(`file:${testDbPath}`);

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(777);
const hash = (): string =>
  Array.from({ length: 16 }, () => Math.floor(rnd() * 16).toString(16)).join('');

let app: express.Application;
// このテストは実ファイルを触らない（スキャンと却下のみ）
const dataDir = '/tmp/ta-duplicates-route-test';

async function makeWork(hashes: string[], platformId: number | null = null): Promise<number> {
  const c = await db.content.create({
    data: {
      title: `dup-${platformId ?? 'x'}`,
      contentTypeId: 'manga',
      platformId,
      thumbnailPath: 'contents/other/1/.meta/thumbnail.webp'
    }
  });
  await db.contentFingerprint.createMany({
    data: hashes.map((h, ordinal) => ({ contentId: c.id, kind: 'image', ordinal, hash: h }))
  });
  await db.contentFile.create({
    data: { contentId: c.id, fileIndex: 0, fileName: 'a.cbz', fileSize: BigInt(1000), length: 20 }
  });
  return c.id;
}

beforeEach(async () => {
  await ensureTestUser(db);
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createDuplicatesRouter(db, dataDir, new BackgroundTaskRegistry()));

  await db.duplicateDismissal.deleteMany();
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.platform.upsert({
    where: { id: 1 },
    create: { id: 1, name: 'DLsite', type: 'purchase' },
    update: {}
  });
  await db.platform.upsert({
    where: { id: 2 },
    create: { id: 2, name: 'FANZA', type: 'purchase' },
    update: {}
  });
});
afterAll(async () => {
  await db.$disconnect();
});

describe('GET /api/duplicates', () => {
  it('重複候補を表示情報つきで返す', async () => {
    const shared = Array.from({ length: 16 }, () => hash());
    await makeWork(shared, 1);
    await makeWork(shared, 2);

    const res = await request(app).get('/api/duplicates');
    expect(res.status).toBe(200);
    expect(res.body.pairs).toHaveLength(1);

    const p = res.body.pairs[0];
    expect(p.verified).toBe(true);
    expect(p.samePlatform).toBe(false); // DLsite 版と FANZA 版
    expect(p.a.title).toBeTruthy();
    expect(p.a.platformName).toBeTruthy();
    // 「どちらを残すか」の判断材料
    expect(p.a.totalBytes).toBe(1000);
    expect(p.a.fileCount).toBe(1);
  });

  it('統計を返す（捨てた分を隠さない）', async () => {
    const res = await request(app).get('/api/duplicates');
    expect(res.status).toBe(200);
    expect(res.body.stats).toMatchObject({ scannedWorks: 0, candidatePairs: 0, truncated: false });
  });

  it('上限を指定できる', async () => {
    for (let i = 0; i < 3; i++) {
      const s = Array.from({ length: 16 }, () => hash());
      await makeWork(s);
      await makeWork(s);
    }
    const res = await request(app).get('/api/duplicates?limit=2');
    expect(res.body.pairs).toHaveLength(2);
  });

  it('不正な limit は既定に丸める', async () => {
    const res = await request(app).get('/api/duplicates?limit=abc');
    expect(res.status).toBe(200);
  });
});

describe('却下の登録と解除', () => {
  it('却下すると候補から消える', async () => {
    const shared = Array.from({ length: 16 }, () => hash());
    const a = await makeWork(shared);
    const b = await makeWork(shared);

    expect((await request(app).get('/api/duplicates')).body.pairs).toHaveLength(1);

    const post = await request(app)
      .post('/api/duplicates/dismissals')
      .send({ contentIdA: b, contentIdB: a }); // 順序を逆に渡しても正規化される
    expect(post.status).toBe(200);
    expect(post.body.contentIdA).toBe(Math.min(a, b));

    const after = await request(app).get('/api/duplicates');
    expect(after.body.pairs).toHaveLength(0);
    expect(after.body.stats.dismissedPairs).toBe(1);
  });

  it('同じペアを二度却下しても増えない', async () => {
    const a = await makeWork([hash()]);
    const b = await makeWork([hash()]);
    await request(app).post('/api/duplicates/dismissals').send({ contentIdA: a, contentIdB: b });
    await request(app).post('/api/duplicates/dismissals').send({ contentIdA: a, contentIdB: b });
    const list = await request(app).get('/api/duplicates/dismissals');
    expect(list.body.dismissals).toHaveLength(1);
  });

  it('却下一覧は表示情報つきで返る', async () => {
    const a = await makeWork([hash()]);
    const b = await makeWork([hash()]);
    await request(app).post('/api/duplicates/dismissals').send({ contentIdA: a, contentIdB: b });
    const list = await request(app).get('/api/duplicates/dismissals');
    expect(list.body.dismissals[0].a.title).toBeTruthy();
    expect(list.body.dismissals[0].dismissedAt).toBeTruthy();
    // 候補一覧と同じくサムネ URL が要る（付け忘れると却下一覧だけ絵が出ない）
    expect(list.body.dismissals[0].a.thumbnailUrl).toBe(`/api/media/${a}/thumbnail`);
    expect(list.body.dismissals[0].b.thumbnailUrl).toBe(`/api/media/${b}/thumbnail`);
    // 内部の実パスは API に出さない
    expect(list.body.dismissals[0].a.thumbnailPath).toBeUndefined();
  });

  it('解除すると候補に戻る', async () => {
    const shared = Array.from({ length: 16 }, () => hash());
    const a = await makeWork(shared);
    const b = await makeWork(shared);
    await request(app).post('/api/duplicates/dismissals').send({ contentIdA: a, contentIdB: b });

    const del = await request(app).delete(`/api/duplicates/dismissals/${a}/${b}`);
    expect(del.status).toBe(200);
    expect((await request(app).get('/api/duplicates')).body.pairs).toHaveLength(1);
  });

  it('解除は順序を問わない', async () => {
    const a = await makeWork([hash()]);
    const b = await makeWork([hash()]);
    await request(app).post('/api/duplicates/dismissals').send({ contentIdA: a, contentIdB: b });
    expect((await request(app).delete(`/api/duplicates/dismissals/${b}/${a}`)).status).toBe(200);
  });

  it('存在しない却下の解除は 404', async () => {
    expect((await request(app).delete('/api/duplicates/dismissals/1/2')).status).toBe(404);
  });

  it('同じ作品どうしは却下できない', async () => {
    const a = await makeWork([hash()]);
    const res = await request(app)
      .post('/api/duplicates/dismissals')
      .send({ contentIdA: a, contentIdB: a });
    expect(res.status).toBe(400);
  });

  it('存在しない作品は 404', async () => {
    const a = await makeWork([hash()]);
    const res = await request(app)
      .post('/api/duplicates/dismissals')
      .send({ contentIdA: a, contentIdB: 999_999 });
    expect(res.status).toBe(404);
  });

  it('知らないキーを混ぜたら 400（効かないフラグを黙って受けない）', async () => {
    const a = await makeWork([hash()]);
    const b = await makeWork([hash()]);
    const res = await request(app)
      .post('/api/duplicates/dismissals')
      .send({ contentIdA: a, contentIdB: b, force: true });
    expect(res.status).toBe(400);
  });
});
