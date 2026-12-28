// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import sharp from 'sharp';
import { createDb } from '../helpers/prismaClient';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createCreatorsRouter } from './creators';
import { stubAuth } from '../test/stubAuth';

// テスト用画像はコードで生成する（バイナリのフィクスチャをリポジトリに置かない）。red を変えると内容（ハッシュ）が変わる
const makeTestPng = (red = 1) =>
  sharp({ create: { width: 32, height: 32, channels: 3, background: { r: red, g: 2, b: 3 } } })
    .png()
    .toBuffer();

const postIcon = (id: number, body: Buffer) =>
  request(app)
    .post(`/api/creators/${id}/icon`)
    .set('Content-Type', 'application/octet-stream')
    .send(body);

// creator / platform（＋Cascade でリンク・ドメイン）を deleteMany するため
// 専用 numbered DB を使う（共有 test.db だと他テストの行を巻き込んで並列衝突する）
const testDbPath = path.resolve(__dirname, '../../prisma/test81.db');
const db = createDb(`file:${testDbPath}`);

let tmpDataDir: string;
let app!: express.Express;

beforeAll(() => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'creator_test_'));
  app = express();
  app.use(express.json());
  // profile は requireScope(req) を呼ぶため認証コンテキストが要る
  app.use(stubAuth());
  app.use('/api', createCreatorsRouter(db, tmpDataDir));
});

afterAll(() => {
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
});

const TEST_PREFIX = '__creator_test__';

beforeEach(async () => {
  await cleanupTestRows();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await cleanupTestRows();
});

// リンクは creator の Cascade で、ドメインは platform の Cascade で一緒に消える。
// content は contentSocialMedia/contentSubscription の author が Restrict のため、
// creator を消す前に（Cascade で assignment/subscription/socialMedia ごと）先に消す
async function cleanupTestRows() {
  await db.content.deleteMany({ where: { title: { startsWith: TEST_PREFIX } } });
  await db.creator.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
  await db.platform.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
}

describe('GET /api/creators', () => {
  it('各アイテムに adult（true / false / null）が載る', async () => {
    await db.creator.createMany({
      data: [
        { name: `${TEST_PREFIX}ad-t`, adult: true },
        { name: `${TEST_PREFIX}ad-f`, adult: false },
        { name: `${TEST_PREFIX}ad-n` }
      ]
    });
    const res = await request(app).get('/api/creators');
    const adultOf = (n: string) =>
      res.body.find((c: { name: string }) => c.name === `${TEST_PREFIX}${n}`).adult;
    expect([adultOf('ad-t'), adultOf('ad-f'), adultOf('ad-n')]).toEqual([true, false, null]);
  });

  it('0件のとき空配列を返す', async () => {
    const res = await request(app).get('/api/creators');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('クリエイター一覧を name 昇順で返す', async () => {
    await db.creator.createMany({
      data: [{ name: `${TEST_PREFIX}Z` }, { name: `${TEST_PREFIX}A` }]
    });
    const res = await request(app).get('/api/creators');
    expect(res.status).toBe(200);
    const items = res.body.filter((c: { name: string }) => c.name.startsWith(TEST_PREFIX));
    expect(items[0].name).toBe(`${TEST_PREFIX}A`);
    expect(items[1].name).toBe(`${TEST_PREFIX}Z`);
  });

  it('各アイテムに usageCount / iconPath / distinguishingText が含まれる', async () => {
    await db.creator.create({ data: { name: `${TEST_PREFIX}check`, distinguishingText: '声優' } });
    const res = await request(app).get('/api/creators');
    const item = res.body.find((c: { name: string }) => c.name === `${TEST_PREFIX}check`);
    expect(item).toBeDefined();
    expect(typeof item.usageCount).toBe('number');
    expect('iconPath' in item).toBe(true);
    expect(item.distinguishingText).toBe('声優');
  });
});

// db push 直後はマスタ（contentType / creatorType）が空のことがあるため、行ごとに upsert して用意する
async function ensureContentType(id: string) {
  return db.contentType.upsert({
    where: { id },
    update: {},
    create: { id, name: `${TEST_PREFIX}ctype_${id}` }
  });
}

async function ensureCreatorType(id: string) {
  return db.creatorType.upsert({
    where: { id },
    update: {},
    create: { id, name: `${TEST_PREFIX}rtype_${id}` }
  });
}

describe('GET /api/creators のroleIds', () => {
  it('複数の作品・役割を担当していると roleIds が重複なく昇順で載る', async () => {
    const ctype = await ensureContentType(`${TEST_PREFIX}ct1`);
    const roleB = await ensureCreatorType(`${TEST_PREFIX}roleB`);
    const roleA = await ensureCreatorType(`${TEST_PREFIX}roleA`);
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}multi_role` } });
    const content1 = await db.content.create({
      data: { title: `${TEST_PREFIX}c1`, contentTypeId: ctype.id }
    });
    const content2 = await db.content.create({
      data: { title: `${TEST_PREFIX}c2`, contentTypeId: ctype.id }
    });
    // 同じ役割を複数作品で担当しても roleIds は重複させない
    await db.contentCreatorAssignment.createMany({
      data: [
        { contentId: content1.id, creatorId: c.id, creatorTypeId: roleB.id },
        { contentId: content2.id, creatorId: c.id, creatorTypeId: roleB.id },
        { contentId: content2.id, creatorId: c.id, creatorTypeId: roleA.id }
      ]
    });

    const res = await request(app).get('/api/creators');
    const item = res.body.find((x: { id: number }) => x.id === c.id);
    expect(item.roleIds).toEqual([roleA.id, roleB.id].sort());
  });

  it('担当が無いクリエイターは roleIds: [] になる', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}no_role` } });
    const res = await request(app).get('/api/creators');
    const item = res.body.find((x: { id: number }) => x.id === c.id);
    expect(item.roleIds).toEqual([]);
  });

  it('usageCount と同じ母集団（ゴミ箱の作品・バリアント子も含む）から roleIds を集計する', async () => {
    const ctype = await ensureContentType(`${TEST_PREFIX}ct2`);
    const roleX = await ensureCreatorType(`${TEST_PREFIX}roleX`);
    const roleY = await ensureCreatorType(`${TEST_PREFIX}roleY`);
    const roleZ = await ensureCreatorType(`${TEST_PREFIX}roleZ`);
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}population` } });
    const normal = await db.content.create({
      data: { title: `${TEST_PREFIX}normal`, contentTypeId: ctype.id }
    });
    const trashed = await db.content.create({
      data: { title: `${TEST_PREFIX}trashed`, contentTypeId: ctype.id, deletedAt: new Date() }
    });
    const variant = await db.content.create({
      data: {
        title: `${TEST_PREFIX}variant`,
        contentTypeId: ctype.id,
        parentContentId: normal.id
      }
    });
    await db.contentCreatorAssignment.createMany({
      data: [
        { contentId: normal.id, creatorId: c.id, creatorTypeId: roleX.id },
        { contentId: trashed.id, creatorId: c.id, creatorTypeId: roleY.id },
        { contentId: variant.id, creatorId: c.id, creatorTypeId: roleZ.id }
      ]
    });

    const res = await request(app).get('/api/creators');
    const item = res.body.find((x: { id: number }) => x.id === c.id);
    expect(item.usageCount).toBe(3);
    expect(item.roleIds).toEqual([roleX.id, roleY.id, roleZ.id].sort());
  });

  it('contentSubscription/contentSocialMedia 経由の usageCount は roleIds を増やさない（片方向）', async () => {
    const ctype = await ensureContentType(`${TEST_PREFIX}ct3`);
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}social_only` } });
    const content = await db.content.create({
      data: { title: `${TEST_PREFIX}social_content`, contentTypeId: ctype.id }
    });
    await db.contentSocialMedia.create({ data: { contentId: content.id, authorId: c.id } });

    const res = await request(app).get('/api/creators');
    const item = res.body.find((x: { id: number }) => x.id === c.id);
    expect(item.usageCount).toBe(1);
    expect(item.roleIds).toEqual([]);
  });
});

describe('購入の作者（作者から買った作品）の数え方', () => {
  async function makeAuthorPurchase(name: string) {
    const ctype = await ensureContentType(`${TEST_PREFIX}ctp`);
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}${name}` } });
    const content = await db.content.create({
      data: { title: `${TEST_PREFIX}${name}_content`, contentTypeId: ctype.id }
    });
    await db.contentPurchase.create({ data: { contentId: content.id, authorId: c.id } });
    return { creator: c, content };
  }

  it('GET /creators の usageCount に数える', async () => {
    const { creator } = await makeAuthorPurchase('pa_usage');
    const res = await request(app).get('/api/creators');
    const item = res.body.find((x: { id: number }) => x.id === creator.id);
    expect(item.usageCount).toBe(1);
  });

  it('GET /creators/overview に作品数が出る', async () => {
    const { creator } = await makeAuthorPurchase('pa_overview');
    const res = await request(app).get('/api/creators/overview');
    const item = res.body.find((x: { id: number }) => x.id === creator.id);
    expect(item?.contentCount).toBe(1);
  });

  it('GET /creators/:id/profile の作品と役割（author）に数える', async () => {
    const { creator } = await makeAuthorPurchase('pa_profile');
    const res = await request(app).get(`/api/creators/${creator.id}/profile`);
    expect(res.status).toBe(200);
    expect(res.body.totalCount).toBe(1);
  });

  it('DELETE は使用中として 409（Restrict の 500 にしない）', async () => {
    const { creator } = await makeAuthorPurchase('pa_delete');
    const res = await request(app).delete(`/api/creators/${creator.id}`);
    expect(res.status).toBe(409);
    expect(await db.creator.count({ where: { id: creator.id } })).toBe(1);
  });
});

describe('POST /api/creators', () => {
  it('adult: true を指定して作成できる', async () => {
    const res = await request(app)
      .post('/api/creators')
      .send({ name: `${TEST_PREFIX}adult`, adult: true });
    expect(res.status).toBe(201);
    expect(res.body.adult).toBe(true);
  });

  it('adult を省略すると null（未設定）になる', async () => {
    const res = await request(app)
      .post('/api/creators')
      .send({ name: `${TEST_PREFIX}noadult` });
    expect(res.status).toBe(201);
    expect(res.body.adult).toBeNull();
  });

  it('adult が真偽値・null 以外なら 400 を返し、作成しない', async () => {
    const res = await request(app)
      .post('/api/creators')
      .send({ name: `${TEST_PREFIX}badadult`, adult: 'yes' });
    expect(res.status).toBe(400);
    expect(await db.creator.count({ where: { name: `${TEST_PREFIX}badadult` } })).toBe(0);
  });

  it('name でクリエイターを作成できる', async () => {
    const res = await request(app)
      .post('/api/creators')
      .send({ name: `${TEST_PREFIX}new` });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe(`${TEST_PREFIX}new`);
    expect(res.body.id).toBeDefined();
    expect(res.body.usageCount).toBe(0);
    expect(res.body.roleIds).toEqual([]);
  });

  it('distinguishingText を指定して作成できる', async () => {
    const res = await request(app)
      .post('/api/creators')
      .send({ name: `${TEST_PREFIX}dt`, distinguishingText: '漫画家' });
    expect(res.status).toBe(201);
    expect(res.body.distinguishingText).toBe('漫画家');
  });

  it('distinguishingText は省略可能（null になる）', async () => {
    const res = await request(app)
      .post('/api/creators')
      .send({ name: `${TEST_PREFIX}nodt` });
    expect(res.status).toBe(201);
    expect(res.body.distinguishingText).toBeNull();
  });

  it('name が未指定のとき 400 を返す', async () => {
    const res = await request(app).post('/api/creators').send({});
    expect(res.status).toBe(400);
  });

  it('同名・同識別テキストのクリエイターは 409 を返す', async () => {
    await db.creator.create({ data: { name: `${TEST_PREFIX}dup` } });
    const res = await request(app)
      .post('/api/creators')
      .send({ name: `${TEST_PREFIX}dup` });
    expect(res.status).toBe(409);
  });

  it('同名でも distinguishingText が異なれば作成できる', async () => {
    await db.creator.create({ data: { name: `${TEST_PREFIX}same`, distinguishingText: '声優' } });
    const res = await request(app)
      .post('/api/creators')
      .send({ name: `${TEST_PREFIX}same`, distinguishingText: '漫画家' });
    expect(res.status).toBe(201);
  });

  it('NFD の name は NFC に正規化して保存される', async () => {
    const nfd = `${TEST_PREFIX}${'が'.normalize('NFD')}`;
    const nfc = `${TEST_PREFIX}${'が'.normalize('NFC')}`;
    expect(nfd).not.toBe(nfc);
    const res = await request(app).post('/api/creators').send({ name: nfd });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe(nfc);
  });
});

describe('PUT /api/creators/:id', () => {
  it('adult を false に更新できる', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}adult-put`, adult: true } });
    const res = await request(app).put(`/api/creators/${c.id}`).send({ adult: false });
    expect(res.status).toBe(200);
    expect(res.body.adult).toBe(false);
  });

  it('adult を省略すると現状維持', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}adult-keep`, adult: true } });
    const res = await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ distinguishingText: '漫画家' });
    expect(res.status).toBe(200);
    expect(res.body.adult).toBe(true);
    expect((await db.creator.findUnique({ where: { id: c.id } }))?.adult).toBe(true);
  });

  it('adult: null で未設定に戻せる', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}adult-null`, adult: true } });
    const res = await request(app).put(`/api/creators/${c.id}`).send({ adult: null });
    expect(res.status).toBe(200);
    expect(res.body.adult).toBeNull();
  });

  it('adult が不正なら 400 を返し、値は変わらない', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}adult-bad`, adult: true } });
    const res = await request(app).put(`/api/creators/${c.id}`).send({ adult: 'no' });
    expect(res.status).toBe(400);
    expect((await db.creator.findUnique({ where: { id: c.id } }))?.adult).toBe(true);
  });

  it('name を更新できる', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}before` } });
    const res = await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ name: `${TEST_PREFIX}after` });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe(`${TEST_PREFIX}after`);
  });

  it('distinguishingText を更新できる', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}upd` } });
    const res = await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ distinguishingText: '声優' });
    expect(res.status).toBe(200);
    expect(res.body.distinguishingText).toBe('声優');
  });

  it('iconPath を null に更新できる', async () => {
    const c = await db.creator.create({
      data: { name: `${TEST_PREFIX}null`, iconPath: '/old.png' }
    });
    const res = await request(app).put(`/api/creators/${c.id}`).send({ iconPath: null });
    expect(res.status).toBe(200);
    expect(res.body.iconPath).toBeNull();
  });

  it('アイコンを外す（iconPath を null にする）とファイルも消える', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}null_file` } });
    expect((await postIcon(c.id, await makeTestPng())).status).toBe(200);

    const res = await request(app).put(`/api/creators/${c.id}`).send({ iconPath: null });
    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(tmpDataDir, 'creators', String(c.id)))).toBe(false);
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app)
      .put('/api/creators/99999')
      .send({ name: `${TEST_PREFIX}x` });
    expect(res.status).toBe(404);
  });

  it('NFD の name は NFC に正規化して保存される', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}rename_before` } });
    const nfd = `${TEST_PREFIX}${'が'.normalize('NFD')}`;
    const nfc = `${TEST_PREFIX}${'が'.normalize('NFC')}`;
    expect(nfd).not.toBe(nfc);
    const res = await request(app).put(`/api/creators/${c.id}`).send({ name: nfd });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe(nfc);
  });
});

describe('POST /api/creators/:id/icon', () => {
  it('アイコンをアップロードして iconPath を更新する（形式は維持される）', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}icon_upload` } });
    const png = await makeTestPng();
    const res = await request(app)
      .post(`/api/creators/${c.id}/icon`)
      .set('Content-Type', 'application/octet-stream')
      .send(png);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const updated = await db.creator.findUnique({ where: { id: c.id } });
    // ファイル名は内容ハッシュ入り（差し替えると URL の鍵が変わり、古い画像をキャッシュから出さない）
    expect(updated?.iconPath).toMatch(new RegExp(`^creators/${c.id}/icon-[0-9a-f]{12}\\.png$`));
    const iconFile = path.join(tmpDataDir, updated?.iconPath as string);
    expect(fs.existsSync(iconFile)).toBe(true);
  });

  it('差し替えるとパスが変わり、古いファイル（固定名の icon.png を含む）が消える', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}icon_replace` } });
    // 従来の固定名で保存されていたアイコン
    const dir = path.join(tmpDataDir, 'creators', String(c.id));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'icon.png'), 'legacy');
    await db.creator.update({
      where: { id: c.id },
      data: { iconPath: `creators/${c.id}/icon.png` }
    });

    const first = await postIcon(c.id, await makeTestPng(1));
    const second = await postIcon(c.id, await makeTestPng(200));
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const after = await db.creator.findUnique({ where: { id: c.id } });
    expect(after?.iconPath).not.toBe(`creators/${c.id}/icon.png`);
    // 残るのは DB が指す新しい 1 枚だけ
    expect(fs.readdirSync(dir)).toEqual([path.basename(after?.iconPath as string)]);
  });

  it('同じ画像を登録し直しても消えない（同名のファイルを keep で守る）', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}icon_same` } });
    const png = await makeTestPng();
    await postIcon(c.id, png);
    const first = await db.creator.findUnique({ where: { id: c.id } });
    await postIcon(c.id, png);
    const again = await db.creator.findUnique({ where: { id: c.id } });

    expect(again?.iconPath).toBe(first?.iconPath);
    expect(fs.existsSync(path.join(tmpDataDir, again?.iconPath as string))).toBe(true);
  });

  it('DB 更新に失敗したときは古いファイルを残す（新ファイル → DB 更新 → 古いファイル削除の順）', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}icon_dbfail` } });
    await postIcon(c.id, await makeTestPng(1));
    const before = await db.creator.findUnique({ where: { id: c.id } });
    vi.spyOn(db.creator, 'update').mockRejectedValueOnce(new Error('db down'));

    const res = await postIcon(c.id, await makeTestPng(200));

    expect(res.status).toBe(500);
    // DB はまだ古いファイルを指しているので、指す先が消えてはいけない
    const after = await db.creator.findUnique({ where: { id: c.id } });
    expect(after?.iconPath).toBe(before?.iconPath);
    expect(fs.existsSync(path.join(tmpDataDir, before?.iconPath as string))).toBe(true);
  });

  it('画像として解釈できないバイト列は 400 を返す', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}icon_bad` } });
    const res = await request(app)
      .post(`/api/creators/${c.id}/icon`)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('fake image data'));
    expect(res.status).toBe(400);
  });

  it('統合で引き継いだ画像を差し替えると、別の id のディレクトリにある古い画像も消える', async () => {
    const inherited = 'creators/999002/icon-inherited.png';
    fs.mkdirSync(path.join(tmpDataDir, 'creators', '999002'), { recursive: true });
    fs.writeFileSync(path.join(tmpDataDir, inherited), 'x');
    const c = await db.creator.create({
      data: { name: `${TEST_PREFIX}icon_inherited`, iconPath: inherited }
    });

    expect((await postIcon(c.id, await makeTestPng())).status).toBe(200);
    expect(fs.existsSync(path.join(tmpDataDir, 'creators', '999002'))).toBe(false);
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app)
      .post('/api/creators/99999/icon')
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('x'));
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/creators/:id', () => {
  it('使用件数 0 のクリエイターを削除できる', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}del` } });
    const res = await request(app).delete(`/api/creators/${c.id}`);
    expect(res.status).toBe(200);
    const found = await db.creator.findUnique({ where: { id: c.id } });
    expect(found).toBeNull();
  });

  it('削除するとアイコンのファイルとディレクトリも消える', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}del_icon` } });
    expect((await postIcon(c.id, await makeTestPng())).status).toBe(200);

    expect((await request(app).delete(`/api/creators/${c.id}`)).status).toBe(200);
    expect(fs.existsSync(path.join(tmpDataDir, 'creators', String(c.id)))).toBe(false);
  });

  it('統合で引き継いだ（別の id のディレクトリにある）アイコンも消える', async () => {
    const inherited = 'creators/999001/icon-inherited.png';
    fs.mkdirSync(path.join(tmpDataDir, 'creators', '999001'), { recursive: true });
    fs.writeFileSync(path.join(tmpDataDir, inherited), 'x');
    const c = await db.creator.create({
      data: { name: `${TEST_PREFIX}del_inherited`, iconPath: inherited }
    });

    expect((await request(app).delete(`/api/creators/${c.id}`)).status).toBe(200);
    expect(fs.existsSync(path.join(tmpDataDir, 'creators', '999001'))).toBe(false);
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app).delete('/api/creators/99999');
    expect(res.status).toBe(404);
  });
});

describe('クリエイターの別名', () => {
  it('GET 一覧: 別名を持つクリエイターは aliases（name 昇順）を含む', async () => {
    const c = await db.creator.create({
      data: {
        name: `${TEST_PREFIX}alias_list`,
        aliases: { create: [{ name: `${TEST_PREFIX}z` }, { name: `${TEST_PREFIX}a` }] }
      }
    });
    const res = await request(app).get('/api/creators');
    const item = res.body.find((x: { id: number }) => x.id === c.id);
    expect(item.aliases).toEqual([`${TEST_PREFIX}a`, `${TEST_PREFIX}z`]);
  });

  it('GET 一覧: 別名 0 件なら aliases: [] が必ず載る', async () => {
    await db.creator.create({ data: { name: `${TEST_PREFIX}alias_none` } });
    const res = await request(app).get('/api/creators');
    const item = res.body.find((x: { name: string }) => x.name === `${TEST_PREFIX}alias_none`);
    expect(item.aliases).toEqual([]);
  });

  it('GET profile: aliases を含む', async () => {
    const c = await db.creator.create({
      data: {
        name: `${TEST_PREFIX}alias_profile`,
        aliases: { create: [{ name: `${TEST_PREFIX}profile_alias` }] }
      }
    });
    const res = await request(app).get(`/api/creators/${c.id}/profile`);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}profile_alias`]);
  });

  it('GET profile / 一覧: coverPath を返す（未設定は null）', async () => {
    const c = await db.creator.create({
      data: {
        name: `${TEST_PREFIX}cover_profile`,
        coverPath: 'creator-covers/1/banner-0123456789ab.png'
      }
    });
    const none = await db.creator.create({ data: { name: `${TEST_PREFIX}cover_none` } });
    const res = await request(app).get(`/api/creators/${c.id}/profile`);
    expect(res.body.coverPath).toBe('creator-covers/1/banner-0123456789ab.png');
    const noneRes = await request(app).get(`/api/creators/${none.id}/profile`);
    expect(noneRes.body.coverPath).toBeNull();
    const list = await request(app).get('/api/creators');
    const item = list.body.find((x: { id: number }) => x.id === c.id);
    expect(item.coverPath).toBe('creator-covers/1/banner-0123456789ab.png');
  });

  it('POST: aliases を指定して作成できる（name 昇順で返る）', async () => {
    const res = await request(app)
      .post('/api/creators')
      .send({ name: `${TEST_PREFIX}alias_post`, aliases: [`${TEST_PREFIX}z`, `${TEST_PREFIX}a`] });
    expect(res.status).toBe(201);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}a`, `${TEST_PREFIX}z`]);
  });

  it('POST: aliases が未指定なら空配列になる', async () => {
    const res = await request(app)
      .post('/api/creators')
      .send({ name: `${TEST_PREFIX}alias_post_none` });
    expect(res.status).toBe(201);
    expect(res.body.aliases).toEqual([]);
  });

  it('POST: 自分の名前と同じ別名は 409 を返し、クリエイター自体も作られない', async () => {
    const name = `${TEST_PREFIX}alias_self_conflict`;
    const res = await request(app)
      .post('/api/creators')
      .send({ name, aliases: [name] });
    expect(res.status).toBe(409);
    const found = await db.creator.findFirst({ where: { name } });
    expect(found).toBeNull();
  });

  it('POST: 他人の名前や別名と重複する別名でも作成できる', async () => {
    await db.creator.create({
      data: {
        name: `${TEST_PREFIX}alias_other_owner`,
        aliases: { create: [{ name: `${TEST_PREFIX}alias_other_alias` }] }
      }
    });
    const res = await request(app)
      .post('/api/creators')
      .send({
        name: `${TEST_PREFIX}alias_new_owner`,
        aliases: [`${TEST_PREFIX}alias_other_owner`, `${TEST_PREFIX}alias_other_alias`]
      });
    expect(res.status).toBe(201);
  });

  it('POST: NFD の alias は NFC に正規化して保存される', async () => {
    const nfd = `${TEST_PREFIX}${'が'.normalize('NFD')}`;
    const nfc = `${TEST_PREFIX}${'が'.normalize('NFC')}`;
    expect(nfd).not.toBe(nfc);
    const res = await request(app)
      .post('/api/creators')
      .send({ name: `${TEST_PREFIX}alias_nfd_post`, aliases: [nfd] });
    expect(res.status).toBe(201);
    expect(res.body.aliases).toEqual([nfc]);
  });

  it('PUT: aliases を指定すると全置換される', async () => {
    const c = await db.creator.create({
      data: {
        name: `${TEST_PREFIX}alias_put_replace`,
        aliases: { create: [{ name: `${TEST_PREFIX}old_alias` }] }
      }
    });
    const res = await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ aliases: [`${TEST_PREFIX}new_alias`] });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}new_alias`]);
    const stored = await db.creatorAlias.findMany({ where: { creatorId: c.id } });
    expect(stored.map((a) => a.name)).toEqual([`${TEST_PREFIX}new_alias`]);
  });

  it('PUT: aliases 未指定なら既存の別名を維持する', async () => {
    const c = await db.creator.create({
      data: {
        name: `${TEST_PREFIX}alias_put_keep`,
        aliases: { create: [{ name: `${TEST_PREFIX}kept_alias` }] }
      }
    });
    const res = await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ distinguishingText: '声優' });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}kept_alias`]);
  });

  it('PUT: 空配列を指定すると全別名が削除される', async () => {
    const c = await db.creator.create({
      data: {
        name: `${TEST_PREFIX}alias_put_clear`,
        aliases: { create: [{ name: `${TEST_PREFIX}to_clear` }] }
      }
    });
    const res = await request(app).put(`/api/creators/${c.id}`).send({ aliases: [] });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([]);
  });

  it('PUT: 既存の別名と同じ名前へ改名すると 409 を返す（変更後の名前で比較する）', async () => {
    const c = await db.creator.create({
      data: {
        name: `${TEST_PREFIX}alias_put_rename_before`,
        aliases: { create: [{ name: `${TEST_PREFIX}alias_put_rename_after` }] }
      }
    });
    const res = await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ name: `${TEST_PREFIX}alias_put_rename_after` });
    expect(res.status).toBe(409);
  });

  it('PUT: name と aliases を同時に変えても、変更後の名前どうしなら通る', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}alias_put_both_before` } });
    const res = await request(app)
      .put(`/api/creators/${c.id}`)
      .send({
        name: `${TEST_PREFIX}alias_put_both_after`,
        aliases: [`${TEST_PREFIX}alias_put_both_before`]
      });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}alias_put_both_before`]);
  });

  it('PUT: 他人の名前や別名と重複する別名でも更新できる', async () => {
    await db.creator.create({ data: { name: `${TEST_PREFIX}alias_put_other_owner` } });
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}alias_put_owner` } });
    const res = await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ aliases: [`${TEST_PREFIX}alias_put_other_owner`] });
    expect(res.status).toBe(200);
  });

  it('PUT: 存在しない ID は 404 を返す', async () => {
    const res = await request(app)
      .put('/api/creators/99999')
      .send({ aliases: [`${TEST_PREFIX}x`] });
    expect(res.status).toBe(404);
  });
});

// platform_domains.domain はグローバル一意なので、ドメインはこのファイル専用の名前空間に切る
const LINK_DOMAIN = 'crlink-a.example.jp';

async function createLinkPlatform(name: string, domain: string) {
  return db.platform.create({
    data: {
      name: `${TEST_PREFIX}${name}`,
      type: 'purchase',
      domains: { create: [{ domain }] }
    }
  });
}

describe('クリエイターの外部リンク', () => {
  it('POST: links 付きで作成し、配列順の sortOrder と正規化済み URL を返す', async () => {
    const res = await request(app)
      .post('/api/creators')
      .send({
        name: `${TEST_PREFIX}links_create`,
        links: [
          { url: `${LINK_DOMAIN}/shop`, label: '  ショップ  ' },
          { url: 'https://example.org/blog' }
        ]
      });
    expect(res.status).toBe(201);
    expect(
      res.body.links.map((l: { url: string; label: string | null; sortOrder: number }) => [
        l.url,
        l.label,
        l.sortOrder
      ])
    ).toEqual([
      [`https://${LINK_DOMAIN}/shop`, 'ショップ', 0],
      ['https://example.org/blog', null, 1]
    ]);
  });

  it('POST: 不正な URL は 400 で、クリエイター自体も作られない', async () => {
    const name = `${TEST_PREFIX}links_bad`;
    const res = await request(app)
      .post('/api/creators')
      .send({ name, links: [{ url: 'ftp://example.com/x' }] });
    expect(res.status).toBe(400);
    expect(await db.creator.findFirst({ where: { name } })).toBeNull();
  });

  it('POST: links 未指定なら links は空配列', async () => {
    const res = await request(app)
      .post('/api/creators')
      .send({ name: `${TEST_PREFIX}links_none` });
    expect(res.status).toBe(201);
    expect(res.body.links).toEqual([]);
  });

  it('PUT: links を渡すと全置換される', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}links_put` } });
    await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ links: [{ url: 'https://example.com/old' }] });
    const res = await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ links: [{ url: 'https://example.net/new', label: '新' }] });
    expect(res.status).toBe(200);
    expect(res.body.links.map((l: { url: string }) => l.url)).toEqual(['https://example.net/new']);
  });

  it('PUT: links 未指定なら既存リンクを消さない', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}links_keep` } });
    await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ links: [{ url: 'https://example.com/keep' }] });
    const res = await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ name: `${TEST_PREFIX}links_keep2` });
    expect(res.status).toBe(200);
    expect(res.body.links.map((l: { url: string }) => l.url)).toEqual(['https://example.com/keep']);
  });

  it('PUT: 空配列を渡すと全削除される', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}links_clear` } });
    await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ links: [{ url: 'https://example.com/x' }] });
    const res = await request(app).put(`/api/creators/${c.id}`).send({ links: [] });
    expect(res.body.links).toEqual([]);
  });

  it('GET 一覧: 各行に解決済みの platform 付きで links が載る', async () => {
    const platform = await createLinkPlatform('ストアA', LINK_DOMAIN);
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}links_list` } });
    await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ links: [{ url: `https://shop.${LINK_DOMAIN}/user/1` }] });

    const res = await request(app).get('/api/creators');
    const item = res.body.find((x: { id: number }) => x.id === c.id);
    // サブドメインは親ドメインの登録へフォールバックする
    expect(item.links[0].platform).toEqual({
      id: platform.id,
      name: platform.name,
      iconPath: null
    });
    expect(item.links[0].resolvedBy).toBe('domain');
  });

  it('GET profile: links が載り、platformId の手動指定は resolvedBy=manual', async () => {
    const platform = await createLinkPlatform('ストアB', 'crlink-b.example.jp');
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}links_profile` } });
    await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ links: [{ url: 'https://example.org/mypage', platformId: platform.id }] });

    const res = await request(app).get(`/api/creators/${c.id}/profile`);
    expect(res.status).toBe(200);
    expect(res.body.links[0].platform.id).toBe(platform.id);
    expect(res.body.links[0].resolvedBy).toBe('manual');
  });

  it('リンク 0 件でも一覧・profile ともに links: [] が必ず載る', async () => {
    // フロントは links を必須フィールドとして扱うため、省略してはいけない
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}links_zero` } });
    const list = await request(app).get('/api/creators');
    expect(list.body.find((x: { id: number }) => x.id === c.id).links).toEqual([]);
    const profile = await request(app).get(`/api/creators/${c.id}/profile`);
    expect(profile.body.links).toEqual([]);
  });

  it('後からドメインを登録すると既存リンクが紐付く（解決を焼き付けない）', async () => {
    const c = await db.creator.create({ data: { name: `${TEST_PREFIX}links_late` } });
    await request(app)
      .put(`/api/creators/${c.id}`)
      .send({ links: [{ url: `https://${LINK_DOMAIN}/late` }] });

    const before = await request(app).get(`/api/creators/${c.id}/profile`);
    expect(before.body.links[0].platform).toBeNull();
    expect(before.body.links[0].resolvedBy).toBeNull();

    const platform = await createLinkPlatform('ストアC', LINK_DOMAIN);
    const after = await request(app).get(`/api/creators/${c.id}/profile`);
    expect(after.body.links[0].platform.id).toBe(platform.id);
  });
});
