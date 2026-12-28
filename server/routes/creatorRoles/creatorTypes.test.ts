// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth } from '../../test/stubAuth';
import { createWriteGuard } from '../../helpers/writeGuard';
import { errorHandler } from '../../middleware/errorHandler';
import { CREATOR_TYPES } from '../../config/masterData';
import { createCreatorRolesRouter } from './index';

// creatorType / contentCreatorAssignment / creatorRoleAlias を deleteMany するため専用 numbered DB を使う
// （共有 test.db だと他テストの役割マスタを消して巻き添えにする）
const db = createTestDb('test132.db');

/** 本番と同じく writeGuard を通す（GET 以外は admin 限定）。errorHandler は HttpError の extra を JSON に載せる */
function buildApp(role: 'admin' | 'user' = 'admin') {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role }));
  app.use('/api', createWriteGuard());
  app.use('/api', createCreatorRolesRouter(db));
  app.use(errorHandler);
  return app;
}
const app = buildApp();
const userApp = buildApp('user');

const BUILTIN_IDS = CREATOR_TYPES.map((t) => t.id);

let seq = 0;

/** 作品 + クリエイターを作って役割 creatorTypeId で割り当てる（usageCount の材料） */
async function createAssignment(creatorTypeId: string) {
  seq += 1;
  const [content, creator] = await Promise.all([
    db.content.create({
      data: { title: `役割テスト作品${seq}`, contentTypeId: 'manga' },
      select: { id: true }
    }),
    db.creator.create({ data: { name: `役割テスト作者${seq}` }, select: { id: true } })
  ]);
  await db.contentCreatorAssignment.create({
    data: { contentId: content.id, creatorId: creator.id, creatorTypeId }
  });
}

/** 採録の役割対応表に 1 行足す（aliasCount の材料） */
async function createAlias(creatorTypeId: string) {
  seq += 1;
  const platform = await db.platform.create({
    data: { name: `役割テストPF${seq}` },
    select: { id: true }
  });
  await db.creatorRoleAlias.create({
    data: { platformId: platform.id, sourceRole: `見出し${seq}`, creatorTypeId }
  });
}

beforeEach(async () => {
  // 参照している側から消す（CreatorRoleAlias は Restrict なので役割より先に消さないと落ちる）
  await db.contentCreatorAssignment.deleteMany();
  await db.creatorRoleAlias.deleteMany();
  await db.content.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
  await db.creatorType.deleteMany();
  // 起動時ブートストラップ相当。投入順（配列順）で入れる — GET の順序をこれに固定する
  await db.creatorType.createMany({ data: CREATOR_TYPES });
  // db push 直後の DB はマスタが空なので、Content の FK が要る作品種別を用意する
  await db.contentType.upsert({
    where: { id: 'manga' },
    update: {},
    create: { id: 'manga', name: '漫画' }
  });
});
afterAll(async () => {
  await db.$disconnect();
});

describe('GET /api/creator-types', () => {
  it('起動時投入の 5 種が投入順で返り、builtin: true・件数 0', async () => {
    const res = await request(app).get('/api/creator-types');

    expect(res.status).toBe(200);
    expect(res.body).toEqual(
      CREATOR_TYPES.map((t) => ({
        id: t.id,
        name: t.name,
        builtin: true,
        usageCount: 0,
        aliasCount: 0
      }))
    );
  });

  it('追加した役割は builtin: false で、割当と対応表の件数が入る', async () => {
    await db.creatorType.create({ data: { id: 'translator', name: '翻訳' } });
    await createAssignment('translator');
    await createAssignment('translator');
    await createAlias('translator');

    const res = await request(app).get('/api/creator-types');

    expect(res.status).toBe(200);
    expect(res.body.at(-1)).toEqual({
      id: 'translator',
      name: '翻訳',
      builtin: false,
      usageCount: 2,
      aliasCount: 1
    });
  });

  it('role=user でも読める（writeGuard は GET を素通しする）', async () => {
    const res = await request(userApp).get('/api/creator-types');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(CREATOR_TYPES.length);
  });
});

describe('POST /api/creator-types', () => {
  it('201 で作成し、builtin: false・件数 0 の DTO を返す', async () => {
    const res = await request(app)
      .post('/api/creator-types')
      .send({ id: 'translator', name: '翻訳' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: 'translator',
      name: '翻訳',
      builtin: false,
      usageCount: 0,
      aliasCount: 0
    });
    expect(await db.creatorType.findUnique({ where: { id: 'translator' } })).toEqual({
      id: 'translator',
      name: '翻訳'
    });
  });

  it('name は trim + NFC で保存する', async () => {
    const nfc = 'プロデューサー'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);

    const res = await request(app)
      .post('/api/creator-types')
      .send({ id: 'producer', name: `  ${nfd}  ` });

    expect(res.status).toBe(201);
    expect(res.body.name).toBe(nfc);
  });

  it.each([
    ['大文字', 'Translator'],
    ['空白', 'trans lator'],
    ['日本語', '翻訳'],
    ['33 文字', 'a'.repeat(33)],
    ['空文字', '']
  ])('id が形式外（%s）なら 400 で issues を返す', async (_label, id) => {
    const res = await request(app).post('/api/creator-types').send({ id, name: '翻訳' });

    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.issues)).toBe(true);
    expect(await db.creatorType.count()).toBe(CREATOR_TYPES.length);
  });

  it('32 文字の id は通る（境界）', async () => {
    const id = 'a'.repeat(32);
    const res = await request(app).post('/api/creator-types').send({ id, name: '境界' });

    expect(res.status).toBe(201);
    expect(res.body.id).toBe(id);
  });

  it.each([
    ['空', ''],
    ['空白だけ', '   '],
    ['51 文字', 'あ'.repeat(51)]
  ])('name が形式外（%s）なら 400', async (_label, name) => {
    const res = await request(app).post('/api/creator-types').send({ id: 'translator', name });

    expect(res.status).toBe(400);
  });

  it('同じ id が既にあれば 409', async () => {
    const res = await request(app)
      .post('/api/creator-types')
      .send({ id: 'author', name: '別の名前' });

    expect(res.status).toBe(409);
  });

  it('同じ name が既にあれば 409', async () => {
    const res = await request(app).post('/api/creator-types').send({ id: 'writer', name: '作者' });

    expect(res.status).toBe(409);
  });

  it('未知のキーは 400（strict）', async () => {
    const res = await request(app)
      .post('/api/creator-types')
      .send({ id: 'translator', name: '翻訳', builtin: true });

    expect(res.status).toBe(400);
  });

  it('role=user は 403（writeGuard）', async () => {
    const res = await request(userApp)
      .post('/api/creator-types')
      .send({ id: 'translator', name: '翻訳' });

    expect(res.status).toBe(403);
    expect(await db.creatorType.count()).toBe(CREATOR_TYPES.length);
  });
});

describe('PUT /api/creator-types/:id', () => {
  it('名前を変えて 200 で DTO を返す', async () => {
    await db.creatorType.create({ data: { id: 'translator', name: '翻訳' } });

    const res = await request(app).put('/api/creator-types/translator').send({ name: '訳者' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: 'translator',
      name: '訳者',
      builtin: false,
      usageCount: 0,
      aliasCount: 0
    });
  });

  it('使用中の役割を改名しても、GET と同じ件数込みの DTO を返す（_count で引き直す）', async () => {
    await db.creatorType.create({ data: { id: 'translator', name: '翻訳' } });
    await createAssignment('translator');
    await createAlias('translator');

    const res = await request(app).put('/api/creator-types/translator').send({ name: '訳者' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: 'translator',
      name: '訳者',
      builtin: false,
      usageCount: 1,
      aliasCount: 1
    });
    const listed = await request(app).get('/api/creator-types');
    expect(listed.body.at(-1)).toEqual(res.body);
  });

  it('builtin でも改名できる（名前だけ）', async () => {
    const res = await request(app).put('/api/creator-types/author').send({ name: '著者' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: 'author', name: '著者', builtin: true });
  });

  it('id をボディに含めると 400（作成後変更不可を strict で守る）', async () => {
    const res = await request(app)
      .put('/api/creator-types/author')
      .send({ id: 'writer', name: '著者' });

    expect(res.status).toBe(400);
    expect(await db.creatorType.findUnique({ where: { id: 'author' } })).toMatchObject({
      name: '作者'
    });
  });

  it('存在しない id は 404', async () => {
    const res = await request(app).put('/api/creator-types/nope').send({ name: '無い' });

    expect(res.status).toBe(404);
  });

  it('他の役割と同じ名前にすると 409', async () => {
    const res = await request(app).put('/api/creator-types/illust').send({ name: '作者' });

    expect(res.status).toBe(409);
  });

  it('role=user は 403', async () => {
    const res = await request(userApp).put('/api/creator-types/author').send({ name: '著者' });

    expect(res.status).toBe(403);
  });
});

describe('DELETE /api/creator-types/:id', () => {
  it('未使用の追加種別は 200 で消える', async () => {
    await db.creatorType.create({ data: { id: 'translator', name: '翻訳' } });

    const res = await request(app).delete('/api/creator-types/translator');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    expect(await db.creatorType.findUnique({ where: { id: 'translator' } })).toBeNull();
  });

  it.each(BUILTIN_IDS)('起動時投入の %s は 409 { builtin: true } で残る', async (id) => {
    const res = await request(app).delete(`/api/creator-types/${id}`);

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ builtin: true });
    expect(await db.creatorType.findUnique({ where: { id } })).not.toBeNull();
  });

  it('作品への割当で使用中なら 409 { usageCount } で、割当も役割も残る', async () => {
    await db.creatorType.create({ data: { id: 'translator', name: '翻訳' } });
    await createAssignment('translator');

    const res = await request(app).delete('/api/creator-types/translator');

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ usageCount: 1, aliasCount: 0 });
    // ContentCreatorAssignment.creatorType は Cascade。ガードが delete より後だと割当が黙って消える
    expect(
      await db.contentCreatorAssignment.count({ where: { creatorTypeId: 'translator' } })
    ).toBe(1);
    expect(await db.creatorType.findUnique({ where: { id: 'translator' } })).not.toBeNull();
  });

  it('採録の役割対応表で使用中なら 409 { aliasCount } で残る', async () => {
    await db.creatorType.create({ data: { id: 'translator', name: '翻訳' } });
    await createAlias('translator');

    const res = await request(app).delete('/api/creator-types/translator');

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ usageCount: 0, aliasCount: 1 });
    expect(await db.creatorRoleAlias.count({ where: { creatorTypeId: 'translator' } })).toBe(1);
  });

  it('存在しない id は 404', async () => {
    const res = await request(app).delete('/api/creator-types/nope');

    expect(res.status).toBe(404);
  });

  it('role=user は 403', async () => {
    await db.creatorType.create({ data: { id: 'translator', name: '翻訳' } });

    const res = await request(userApp).delete('/api/creator-types/translator');

    expect(res.status).toBe(403);
    expect(await db.creatorType.findUnique({ where: { id: 'translator' } })).not.toBeNull();
  });
});
