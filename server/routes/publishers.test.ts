// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import sharp from 'sharp';
import { createDb } from '../helpers/prismaClient';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createPublishersRouter } from './publishers';
import { stubAuth } from '../test/stubAuth';

// テスト用画像はコードで生成する（バイナリのフィクスチャをリポジトリに置かない）。red を変えると内容（ハッシュ）が変わる
const makeTestWebp = (red = 1) =>
  sharp({ create: { width: 32, height: 32, channels: 3, background: { r: red, g: 2, b: 3 } } })
    .webp()
    .toBuffer();

const postIcon = (id: number, body: Buffer) =>
  request(app)
    .post(`/api/publishers/${id}/icon`)
    .set('Content-Type', 'application/octet-stream')
    .send(body);

// publisher / platform（＋Cascade でリンク・ドメイン）を deleteMany するため
// 専用 numbered DB を使う（共有 test.db だと他テストの行を巻き込んで並列衝突する）
const testDbPath = path.resolve(__dirname, '../../prisma/test80.db');
const db = createDb(`file:${testDbPath}`);

let tmpDataDir: string;
let app!: express.Express;

beforeAll(() => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pub_test_'));
  app = express();
  app.use(express.json());
  // profile は requireScope(req) を呼ぶため認証コンテキストが要る
  app.use(stubAuth());
  app.use('/api', createPublishersRouter(db, tmpDataDir));
});

afterAll(() => {
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
});

const TEST_PREFIX = '__pub_test__';

beforeEach(async () => {
  await cleanupTestRows();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await cleanupTestRows();
});

// リンクは publisher の Cascade で、ドメインは platform の Cascade で一緒に消える
async function cleanupTestRows() {
  await db.publisher.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
  await db.platform.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
}

describe('GET /api/publishers', () => {
  it('0件のとき空配列を返す', async () => {
    const res = await request(app).get('/api/publishers');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('パブリッシャー一覧を name 昇順で返す', async () => {
    await db.publisher.createMany({
      data: [{ name: `${TEST_PREFIX}Z` }, { name: `${TEST_PREFIX}A` }]
    });
    const res = await request(app).get('/api/publishers');
    expect(res.status).toBe(200);
    const items = res.body.filter((p: { name: string }) => p.name.startsWith(TEST_PREFIX));
    expect(items[0].name).toBe(`${TEST_PREFIX}A`);
    expect(items[1].name).toBe(`${TEST_PREFIX}Z`);
  });

  it('各アイテムに usageCount と iconPath フィールドが含まれる', async () => {
    await db.publisher.create({ data: { name: `${TEST_PREFIX}check` } });
    const res = await request(app).get('/api/publishers');
    const item = res.body.find((p: { name: string }) => p.name === `${TEST_PREFIX}check`);
    expect(item).toBeDefined();
    expect(typeof item.usageCount).toBe('number');
    expect('iconPath' in item).toBe(true);
  });
});

describe('POST /api/publishers', () => {
  it('name でパブリッシャーを作成できる', async () => {
    const res = await request(app)
      .post('/api/publishers')
      .send({ name: `${TEST_PREFIX}new` });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe(`${TEST_PREFIX}new`);
    expect(res.body.id).toBeDefined();
  });

  it('iconPath を指定して作成できる', async () => {
    const res = await request(app)
      .post('/api/publishers')
      .send({ name: `${TEST_PREFIX}icon`, iconPath: '/icons/test.png' });
    expect(res.status).toBe(201);
    expect(res.body.iconPath).toBe('/icons/test.png');
  });

  it('iconPath は省略可能（null になる）', async () => {
    const res = await request(app)
      .post('/api/publishers')
      .send({ name: `${TEST_PREFIX}noicon` });
    expect(res.status).toBe(201);
    expect(res.body.iconPath).toBeNull();
  });

  it('name が未指定のとき 400 を返す', async () => {
    const res = await request(app).post('/api/publishers').send({});
    expect(res.status).toBe(400);
  });

  it('同名のパブリッシャーは 409 を返す', async () => {
    await db.publisher.create({ data: { name: `${TEST_PREFIX}dup` } });
    const res = await request(app)
      .post('/api/publishers')
      .send({ name: `${TEST_PREFIX}dup` });
    expect(res.status).toBe(409);
  });

  it('NFD の name は NFC に正規化して保存される', async () => {
    const nfd = `${TEST_PREFIX}${'が'.normalize('NFD')}`;
    const nfc = `${TEST_PREFIX}${'が'.normalize('NFC')}`;
    expect(nfd).not.toBe(nfc);
    const res = await request(app).post('/api/publishers').send({ name: nfd });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe(nfc);
  });
});

describe('PUT /api/publishers/:id', () => {
  it('name を更新できる', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}before` } });
    const res = await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ name: `${TEST_PREFIX}after` });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe(`${TEST_PREFIX}after`);
  });

  it('iconPath を更新できる', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}upd` } });
    const res = await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ iconPath: '/new/path.png' });
    expect(res.status).toBe(200);
    expect(res.body.iconPath).toBe('/new/path.png');
  });

  it('iconPath を null に更新できる', async () => {
    const p = await db.publisher.create({
      data: { name: `${TEST_PREFIX}null`, iconPath: '/old.png' }
    });
    const res = await request(app).put(`/api/publishers/${p.id}`).send({ iconPath: null });
    expect(res.status).toBe(200);
    expect(res.body.iconPath).toBeNull();
  });

  it('アイコンを外す（iconPath を null にする）とファイルも消える', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}null_file` } });
    expect((await postIcon(p.id, await makeTestWebp())).status).toBe(200);
    const dir = path.join(tmpDataDir, 'publishers', String(p.id));

    const res = await request(app).put(`/api/publishers/${p.id}`).send({ iconPath: null });
    expect(res.status).toBe(200);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('iconPath を送らない更新ではアイコンに触らない', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}keep_file` } });
    expect((await postIcon(p.id, await makeTestWebp())).status).toBe(200);
    const dir = path.join(tmpDataDir, 'publishers', String(p.id));

    await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ name: `${TEST_PREFIX}keep_file2` });
    expect(fs.readdirSync(dir)).toHaveLength(1);
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app)
      .put('/api/publishers/99999')
      .send({ name: `${TEST_PREFIX}x` });
    expect(res.status).toBe(404);
  });

  it('NFD の name は NFC に正規化して保存される', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}rename_before` } });
    const nfd = `${TEST_PREFIX}${'が'.normalize('NFD')}`;
    const nfc = `${TEST_PREFIX}${'が'.normalize('NFC')}`;
    expect(nfd).not.toBe(nfc);
    const res = await request(app).put(`/api/publishers/${p.id}`).send({ name: nfd });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe(nfc);
  });
});

describe('パブリッシャーの読み（nameReading）', () => {
  it('POST: 読みを指定して作成でき、前後の空白を落として NFC で保存する', async () => {
    const nfd = ` ${'ガ'.normalize('NFD')}イド `;
    expect(nfd.trim()).not.toBe(nfd.trim().normalize('NFC'));
    const res = await request(app)
      .post('/api/publishers')
      .send({ name: `${TEST_PREFIX}reading`, nameReading: nfd });
    expect(res.status).toBe(201);
    expect(res.body.nameReading).toBe('ガイド');
  });

  it('POST: 読みの省略・空文字は null', async () => {
    const omitted = await request(app)
      .post('/api/publishers')
      .send({ name: `${TEST_PREFIX}reading_none` });
    expect(omitted.body.nameReading).toBeNull();
    const blank = await request(app)
      .post('/api/publishers')
      .send({ name: `${TEST_PREFIX}reading_blank`, nameReading: '  ' });
    expect(blank.body.nameReading).toBeNull();
  });

  it('PUT: 未指定なら触らず、null / 空文字なら消す', async () => {
    const p = await db.publisher.create({
      data: { name: `${TEST_PREFIX}reading_put`, nameReading: 'よみ' }
    });
    const kept = await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ name: `${TEST_PREFIX}reading_put2` });
    expect(kept.body.nameReading).toBe('よみ');
    const updated = await request(app).put(`/api/publishers/${p.id}`).send({ nameReading: 'ヨミ' });
    expect(updated.body.nameReading).toBe('ヨミ');
    const cleared = await request(app).put(`/api/publishers/${p.id}`).send({ nameReading: '' });
    expect(cleared.body.nameReading).toBeNull();
  });

  it('文字列でない・200 文字を超える読みは 400 で、何も書かない', async () => {
    const p = await db.publisher.create({
      data: { name: `${TEST_PREFIX}reading_bad`, nameReading: 'よみ' }
    });
    const tooLong = await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ nameReading: 'あ'.repeat(201) });
    expect(tooLong.status).toBe(400);
    const notString = await request(app)
      .post('/api/publishers')
      .send({ name: `${TEST_PREFIX}reading_num`, nameReading: 1 });
    expect(notString.status).toBe(400);
    expect((await db.publisher.findUnique({ where: { id: p.id } }))?.nameReading).toBe('よみ');
    expect(await db.publisher.count({ where: { name: `${TEST_PREFIX}reading_num` } })).toBe(0);
  });

  it('GET 一覧に読みが載る', async () => {
    await db.publisher.create({ data: { name: `${TEST_PREFIX}reading_get`, nameReading: 'よみ' } });
    const res = await request(app).get('/api/publishers');
    const row = res.body.find((p: { name: string }) => p.name === `${TEST_PREFIX}reading_get`);
    expect(row.nameReading).toBe('よみ');
  });
});

describe('POST /api/publishers/:id/icon', () => {
  it('アイコンをアップロードして iconPath を更新する（形式は維持される）', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}icon_upload` } });
    const webp = await makeTestWebp();
    const res = await request(app)
      .post(`/api/publishers/${p.id}/icon`)
      .set('Content-Type', 'application/octet-stream')
      .send(webp);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const updated = await db.publisher.findUnique({ where: { id: p.id } });
    // ファイル名は内容ハッシュ入り（差し替えると URL の鍵が変わり、古い画像をキャッシュから出さない）
    expect(updated?.iconPath).toMatch(new RegExp(`^publishers/${p.id}/icon-[0-9a-f]{12}\\.webp$`));
    const iconFile = path.join(tmpDataDir, updated?.iconPath as string);
    // 512px 以下は無加工で保存されるので、アップロードしたバイト列と一致する
    expect(fs.readFileSync(iconFile).equals(webp)).toBe(true);
  });

  it('差し替えるとパスが変わり、古いファイル（固定名の icon.png を含む）が消える', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}icon_replace` } });
    // 従来の固定名で保存されていたアイコン
    const dir = path.join(tmpDataDir, 'publishers', String(p.id));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'icon.png'), 'legacy');
    await db.publisher.update({
      where: { id: p.id },
      data: { iconPath: `publishers/${p.id}/icon.png` }
    });

    const first = await postIcon(p.id, await makeTestWebp(1));
    const second = await postIcon(p.id, await makeTestWebp(200));
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const after = await db.publisher.findUnique({ where: { id: p.id } });
    expect(after?.iconPath).not.toBe(`publishers/${p.id}/icon.png`);
    // 残るのは DB が指す新しい 1 枚だけ
    expect(fs.readdirSync(dir)).toEqual([path.basename(after?.iconPath as string)]);
  });

  it('同じ画像を登録し直しても消えない（同名のファイルを keep で守る）', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}icon_same` } });
    const webp = await makeTestWebp();
    await postIcon(p.id, webp);
    const first = await db.publisher.findUnique({ where: { id: p.id } });
    await postIcon(p.id, webp);
    const again = await db.publisher.findUnique({ where: { id: p.id } });

    expect(again?.iconPath).toBe(first?.iconPath);
    expect(fs.existsSync(path.join(tmpDataDir, again?.iconPath as string))).toBe(true);
  });

  it('DB 更新に失敗したときは古いファイルを残す（新ファイル → DB 更新 → 古いファイル削除の順）', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}icon_dbfail` } });
    await postIcon(p.id, await makeTestWebp(1));
    const before = await db.publisher.findUnique({ where: { id: p.id } });
    vi.spyOn(db.publisher, 'update').mockRejectedValueOnce(new Error('db down'));

    const res = await postIcon(p.id, await makeTestWebp(200));

    expect(res.status).toBe(500);
    // DB はまだ古いファイルを指しているので、指す先が消えてはいけない
    const after = await db.publisher.findUnique({ where: { id: p.id } });
    expect(after?.iconPath).toBe(before?.iconPath);
    expect(fs.existsSync(path.join(tmpDataDir, before?.iconPath as string))).toBe(true);
  });

  it('画像として解釈できないバイト列は 400 を返す', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}icon_bad` } });
    const res = await request(app)
      .post(`/api/publishers/${p.id}/icon`)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('fake image data'));
    expect(res.status).toBe(400);
  });

  it('統合で引き継いだ画像を差し替えると、別の id のディレクトリにある古い画像も消える', async () => {
    const inherited = 'publishers/999002/icon-inherited.png';
    fs.mkdirSync(path.join(tmpDataDir, 'publishers', '999002'), { recursive: true });
    fs.writeFileSync(path.join(tmpDataDir, inherited), 'x');
    const p = await db.publisher.create({
      data: { name: `${TEST_PREFIX}icon_inherited`, iconPath: inherited }
    });

    expect((await postIcon(p.id, await makeTestWebp())).status).toBe(200);
    expect(fs.existsSync(path.join(tmpDataDir, 'publishers', '999002'))).toBe(false);
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app)
      .post('/api/publishers/99999/icon')
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('x'));
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/publishers/:id', () => {
  it('使用件数 0 のパブリッシャーを削除できる', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}del` } });
    const res = await request(app).delete(`/api/publishers/${p.id}`);
    expect(res.status).toBe(200);
    const found = await db.publisher.findUnique({ where: { id: p.id } });
    expect(found).toBeNull();
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app).delete('/api/publishers/99999');
    expect(res.status).toBe(404);
  });

  it('削除するとアイコンのファイルとディレクトリも消える', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}del_icon` } });
    expect((await postIcon(p.id, await makeTestWebp())).status).toBe(200);
    const dir = path.join(tmpDataDir, 'publishers', String(p.id));
    expect(fs.readdirSync(dir)).toHaveLength(1);

    expect((await request(app).delete(`/api/publishers/${p.id}`)).status).toBe(200);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('統合で引き継いだ（別の id のディレクトリにある）アイコンも消える', async () => {
    // 統合では消える側の iconPath を文字列のまま引き継ぐので、画像は消えた側の id のディレクトリに残っている
    const inherited = 'publishers/999001/icon-inherited.png';
    fs.mkdirSync(path.join(tmpDataDir, 'publishers', '999001'), { recursive: true });
    fs.writeFileSync(path.join(tmpDataDir, inherited), 'x');
    const p = await db.publisher.create({
      data: { name: `${TEST_PREFIX}del_inherited`, iconPath: inherited }
    });

    expect((await request(app).delete(`/api/publishers/${p.id}`)).status).toBe(200);
    expect(fs.existsSync(path.join(tmpDataDir, 'publishers', '999001'))).toBe(false);
  });

  it('使用中で消せなかったときはアイコンも残す', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}del_inuse` } });
    expect((await postIcon(p.id, await makeTestWebp())).status).toBe(200);
    vi.spyOn(db.publisher, 'delete').mockRejectedValueOnce(new Error('boom'));

    expect((await request(app).delete(`/api/publishers/${p.id}`)).status).toBe(500);
    expect(fs.readdirSync(path.join(tmpDataDir, 'publishers', String(p.id)))).toHaveLength(1);
  });
});

describe('パブリッシャーの別名', () => {
  it('GET 一覧: 別名を持つパブリッシャーは aliases（name 昇順）を含む', async () => {
    const p = await db.publisher.create({
      data: {
        name: `${TEST_PREFIX}alias_list`,
        aliases: { create: [{ name: `${TEST_PREFIX}z` }, { name: `${TEST_PREFIX}a` }] }
      }
    });
    const res = await request(app).get('/api/publishers');
    const item = res.body.find((x: { id: number }) => x.id === p.id);
    expect(item.aliases).toEqual([`${TEST_PREFIX}a`, `${TEST_PREFIX}z`]);
  });

  it('GET 一覧: 別名 0 件なら aliases: [] が必ず載る', async () => {
    await db.publisher.create({ data: { name: `${TEST_PREFIX}alias_none` } });
    const res = await request(app).get('/api/publishers');
    const item = res.body.find((x: { name: string }) => x.name === `${TEST_PREFIX}alias_none`);
    expect(item.aliases).toEqual([]);
  });

  it('GET profile: aliases を含む', async () => {
    const p = await db.publisher.create({
      data: {
        name: `${TEST_PREFIX}alias_profile`,
        aliases: { create: [{ name: `${TEST_PREFIX}profile_alias` }] }
      }
    });
    const res = await request(app).get(`/api/publishers/${p.id}/profile`);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}profile_alias`]);
  });

  it('POST: aliases を指定して作成できる（name 昇順で返る）', async () => {
    const res = await request(app)
      .post('/api/publishers')
      .send({ name: `${TEST_PREFIX}alias_post`, aliases: [`${TEST_PREFIX}z`, `${TEST_PREFIX}a`] });
    expect(res.status).toBe(201);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}a`, `${TEST_PREFIX}z`]);
  });

  it('POST: aliases が未指定なら空配列になる', async () => {
    const res = await request(app)
      .post('/api/publishers')
      .send({ name: `${TEST_PREFIX}alias_post_none` });
    expect(res.status).toBe(201);
    expect(res.body.aliases).toEqual([]);
  });

  it('POST: NFD の alias は NFC に正規化して保存される', async () => {
    const nfd = `${TEST_PREFIX}${'が'.normalize('NFD')}`;
    const nfc = `${TEST_PREFIX}${'が'.normalize('NFC')}`;
    expect(nfd).not.toBe(nfc);
    const res = await request(app)
      .post('/api/publishers')
      .send({ name: `${TEST_PREFIX}alias_nfd_post`, aliases: [nfd] });
    expect(res.status).toBe(201);
    expect(res.body.aliases).toEqual([nfc]);
  });

  it('POST: 自分の名前と同じ別名は 409 を返し、パブリッシャー自体も作られない', async () => {
    const name = `${TEST_PREFIX}alias_self_conflict`;
    const res = await request(app)
      .post('/api/publishers')
      .send({ name, aliases: [name] });
    expect(res.status).toBe(409);
    expect(await db.publisher.findFirst({ where: { name } })).toBeNull();
  });

  it('POST: 名前が既存の別名と重複するなら 409', async () => {
    await db.publisher.create({
      data: {
        name: `${TEST_PREFIX}post_name_vs_alias_owner`,
        aliases: { create: [{ name: `${TEST_PREFIX}post_name_vs_alias_target` }] }
      }
    });
    const res = await request(app)
      .post('/api/publishers')
      .send({ name: `${TEST_PREFIX}post_name_vs_alias_target` });
    expect(res.status).toBe(409);
  });

  it('POST: 別名が既存の本名と重複するなら 409', async () => {
    await db.publisher.create({ data: { name: `${TEST_PREFIX}post_alias_vs_name_target` } });
    const res = await request(app)
      .post('/api/publishers')
      .send({
        name: `${TEST_PREFIX}post_alias_vs_name_new`,
        aliases: [`${TEST_PREFIX}post_alias_vs_name_target`]
      });
    expect(res.status).toBe(409);
  });

  it('POST: 別名が既存の別名と重複するなら 409', async () => {
    await db.publisher.create({
      data: {
        name: `${TEST_PREFIX}post_alias_vs_alias_owner`,
        aliases: { create: [{ name: `${TEST_PREFIX}post_alias_vs_alias_target` }] }
      }
    });
    const res = await request(app)
      .post('/api/publishers')
      .send({
        name: `${TEST_PREFIX}post_alias_vs_alias_new`,
        aliases: [`${TEST_PREFIX}post_alias_vs_alias_target`]
      });
    expect(res.status).toBe(409);
  });

  it('PUT: aliases を指定すると全置換される', async () => {
    const p = await db.publisher.create({
      data: {
        name: `${TEST_PREFIX}alias_put_replace`,
        aliases: { create: [{ name: `${TEST_PREFIX}old_alias` }] }
      }
    });
    const res = await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ aliases: [`${TEST_PREFIX}new_alias`] });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}new_alias`]);
    const stored = await db.publisherAlias.findMany({ where: { publisherId: p.id } });
    expect(stored.map((a) => a.name)).toEqual([`${TEST_PREFIX}new_alias`]);
  });

  it('PUT: aliases 未指定なら既存の別名を維持する', async () => {
    const p = await db.publisher.create({
      data: {
        name: `${TEST_PREFIX}alias_put_keep`,
        aliases: { create: [{ name: `${TEST_PREFIX}kept_alias` }] }
      }
    });
    const res = await request(app).put(`/api/publishers/${p.id}`).send({ iconPath: '/kept.png' });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}kept_alias`]);
  });

  it('PUT: 空配列を指定すると全別名が削除される', async () => {
    const p = await db.publisher.create({
      data: {
        name: `${TEST_PREFIX}alias_put_clear`,
        aliases: { create: [{ name: `${TEST_PREFIX}to_clear` }] }
      }
    });
    const res = await request(app).put(`/api/publishers/${p.id}`).send({ aliases: [] });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([]);
  });

  it('PUT: 別名をそのまま送り直しても 409 にならない（自分自身の別名とは比較しない）', async () => {
    const p = await db.publisher.create({
      data: {
        name: `${TEST_PREFIX}alias_put_idempotent`,
        aliases: { create: [{ name: `${TEST_PREFIX}idempotent_alias` }] }
      }
    });
    const res = await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ aliases: [`${TEST_PREFIX}idempotent_alias`] });
    expect(res.status).toBe(200);
  });

  it('PUT: 改名しつつ旧名を別名へ落とす更新が1リクエストで通る', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}carry_before` } });
    const res = await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({
        name: `${TEST_PREFIX}carry_after`,
        aliases: [`${TEST_PREFIX}carry_before`]
      });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe(`${TEST_PREFIX}carry_after`);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}carry_before`]);
  });

  it('PUT: 自分の別名だった文字列へ改名できる（別名から名前への昇格）', async () => {
    const p = await db.publisher.create({
      data: {
        name: `${TEST_PREFIX}promote_before`,
        aliases: { create: [{ name: `${TEST_PREFIX}promote_target` }] }
      }
    });
    const res = await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ name: `${TEST_PREFIX}promote_target`, aliases: [] });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe(`${TEST_PREFIX}promote_target`);
    expect(res.body.aliases).toEqual([]);
  });

  it('PUT: name と aliases を同時に変えても、変更後の名前どうしなら通る', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}both_before` } });
    const res = await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({
        name: `${TEST_PREFIX}both_after`,
        aliases: [`${TEST_PREFIX}both_before`]
      });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}both_before`]);
  });

  it('PUT: 既存の別名と同じ名前へ改名すると 409（他者の別名との比較）', async () => {
    await db.publisher.create({
      data: {
        name: `${TEST_PREFIX}rename_conflict_owner`,
        aliases: { create: [{ name: `${TEST_PREFIX}rename_conflict_alias` }] }
      }
    });
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}rename_conflict_before` } });
    const res = await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ name: `${TEST_PREFIX}rename_conflict_alias` });
    expect(res.status).toBe(409);
  });

  it('PUT: 別名が既存の本名と重複するなら 409', async () => {
    await db.publisher.create({ data: { name: `${TEST_PREFIX}put_alias_vs_name_target` } });
    const p = await db.publisher.create({
      data: { name: `${TEST_PREFIX}put_alias_vs_name_owner` }
    });
    const res = await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ aliases: [`${TEST_PREFIX}put_alias_vs_name_target`] });
    expect(res.status).toBe(409);
  });

  it('PUT: 別名が既存の別名と重複するなら 409', async () => {
    await db.publisher.create({
      data: {
        name: `${TEST_PREFIX}put_alias_vs_alias_owner1`,
        aliases: { create: [{ name: `${TEST_PREFIX}put_alias_vs_alias_target` }] }
      }
    });
    const p = await db.publisher.create({
      data: { name: `${TEST_PREFIX}put_alias_vs_alias_owner2` }
    });
    const res = await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ aliases: [`${TEST_PREFIX}put_alias_vs_alias_target`] });
    expect(res.status).toBe(409);
  });

  it('PUT: 存在しない ID は 404 を返す', async () => {
    const res = await request(app)
      .put('/api/publishers/99999')
      .send({ aliases: [`${TEST_PREFIX}x`] });
    expect(res.status).toBe(404);
  });
});

// platform_domains.domain はグローバル一意なので、ドメインはこのファイル専用の名前空間に切る
const LINK_DOMAIN = 'pblink-a.example.jp';

async function createLinkPlatform(name: string, domain: string) {
  return db.platform.create({
    data: { name: `${TEST_PREFIX}${name}`, type: 'purchase', domains: { create: [{ domain }] } }
  });
}

describe('パブリッシャーの外部リンク', () => {
  it('POST: links 付きで作成し、配列順の sortOrder と正規化済み URL を返す', async () => {
    const res = await request(app)
      .post('/api/publishers')
      .send({
        name: `${TEST_PREFIX}links_create`,
        links: [
          { url: `${LINK_DOMAIN}/circle` },
          { url: 'https://example.org/news', label: '告知' }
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
      [`https://${LINK_DOMAIN}/circle`, null, 0],
      ['https://example.org/news', '告知', 1]
    ]);
  });

  it('POST: 不正な URL は 400 で、パブリッシャー自体も作られない', async () => {
    const name = `${TEST_PREFIX}links_bad`;
    const res = await request(app)
      .post('/api/publishers')
      .send({ name, links: [{ url: 'ftp://example.com/x' }] });
    expect(res.status).toBe(400);
    expect(await db.publisher.findFirst({ where: { name } })).toBeNull();
  });

  it('PUT: links を渡すと全置換され、未指定なら既存リンクを消さない', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}links_put` } });
    await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ links: [{ url: 'https://example.com/old' }] });
    const replaced = await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ links: [{ url: 'https://example.net/new' }] });
    expect(replaced.body.links.map((l: { url: string }) => l.url)).toEqual([
      'https://example.net/new'
    ]);
    const kept = await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ name: `${TEST_PREFIX}links_put2` });
    expect(kept.body.links.map((l: { url: string }) => l.url)).toEqual(['https://example.net/new']);
  });

  it('PUT: 空配列を渡すと全削除される', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}links_clear` } });
    await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ links: [{ url: 'https://example.com/x' }] });
    const res = await request(app).put(`/api/publishers/${p.id}`).send({ links: [] });
    expect(res.body.links).toEqual([]);
  });

  it('GET 一覧: 各行に解決済みの platform 付きで links が載る', async () => {
    const platform = await createLinkPlatform('ストアA', LINK_DOMAIN);
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}links_list` } });
    await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ links: [{ url: `https://shop.${LINK_DOMAIN}/c/1` }] });

    const res = await request(app).get('/api/publishers');
    const item = res.body.find((x: { id: number }) => x.id === p.id);
    // サブドメインは親ドメインの登録へフォールバックする
    expect(item.links[0].platform).toEqual({
      id: platform.id,
      name: platform.name,
      iconPath: null
    });
    expect(item.links[0].resolvedBy).toBe('domain');
  });

  it('GET profile: links が載り、platformId の手動指定は resolvedBy=manual', async () => {
    const platform = await createLinkPlatform('ストアB', 'pblink-b.example.jp');
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}links_profile` } });
    await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ links: [{ url: 'https://example.org/official', platformId: platform.id }] });

    const res = await request(app).get(`/api/publishers/${p.id}/profile`);
    expect(res.status).toBe(200);
    expect(res.body.links[0].platform.id).toBe(platform.id);
    expect(res.body.links[0].resolvedBy).toBe('manual');
  });

  it('リンク 0 件でも一覧・profile ともに links: [] が必ず載る', async () => {
    // フロントは links を必須フィールドとして扱うため、省略してはいけない
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}links_zero` } });
    const list = await request(app).get('/api/publishers');
    expect(list.body.find((x: { id: number }) => x.id === p.id).links).toEqual([]);
    const profile = await request(app).get(`/api/publishers/${p.id}/profile`);
    expect(profile.body.links).toEqual([]);
  });

  it('後からドメインを登録すると既存リンクが紐付く（解決を焼き付けない）', async () => {
    const p = await db.publisher.create({ data: { name: `${TEST_PREFIX}links_late` } });
    await request(app)
      .put(`/api/publishers/${p.id}`)
      .send({ links: [{ url: `https://${LINK_DOMAIN}/late` }] });

    const before = await request(app).get(`/api/publishers/${p.id}/profile`);
    expect(before.body.links[0].platform).toBeNull();

    const platform = await createLinkPlatform('ストアC', LINK_DOMAIN);
    const after = await request(app).get(`/api/publishers/${p.id}/profile`);
    expect(after.body.links[0].platform.id).toBe(platform.id);
    expect(after.body.links[0].resolvedBy).toBe('domain');
  });
});
