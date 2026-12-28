// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import sharp from 'sharp';
import { createDb } from '../helpers/prismaClient';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createPlatformsRouter } from './platforms';
import { findPlatformByName } from '../helpers/platformLookup';
import { saveProfileImage } from '../helpers/inbox/creatorProfiles/profileImageStore';
import { savePublisherProfileImage } from '../helpers/inbox/publisherProfiles/publisherProfileStore';
import { savePlanImage } from '../helpers/inbox/plans/planImageStore';
import { errorHandler } from '../middleware/errorHandler';

// platform（＋Cascade でドメイン）を deleteMany するため専用 numbered DB を使う
// （共有 test.db だと他テストが作った platform まで消して並列衝突する）
const testDbPath = path.resolve(__dirname, '../../prisma/test82.db');
const db = createDb(`file:${testDbPath}`);

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'platform_test_'));

const app = express();
app.use(express.json());
app.use('/api', createPlatformsRouter(db, tmpDataDir));
app.use(errorHandler);

const TEST_PREFIX = 'テストPF-';
const TEST_NAMES = [`${TEST_PREFIX}A`, `${TEST_PREFIX}B`, `${TEST_PREFIX}C`];

// platform_domains.domain はグローバル一意なので、ドメインはこのファイル専用の名前空間に切る
const DOMAIN_A = 'pfdom-a.example.com';
const DOMAIN_B = 'pfdom-b.example.net';
const DOMAIN_C = 'pfdom-c.example.org';

// テスト用画像はコードで生成する（バイナリのフィクスチャをリポジトリに置かない）。red を変えると内容（ハッシュ）が変わる
const makeTestPng = (red = 9) =>
  sharp({ create: { width: 24, height: 24, channels: 3, background: { r: red, g: 9, b: 9 } } })
    .png()
    .toBuffer();

const postIcon = (id: number, body: Buffer) =>
  request(app)
    .post(`/api/platforms/${id}/icon`)
    .set('Content-Type', 'application/octet-stream')
    .send(body);

async function cleanupPlatforms() {
  // ドメインは Cascade で消えるので platform だけ消せばよい
  await db.platform.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
}

beforeEach(cleanupPlatforms);
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanupPlatforms();
});

afterAll(() => {
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
});

describe('GET /api/platforms', () => {
  it('プラットフォームが0件のとき空配列を返す', async () => {
    const res = await request(app).get('/api/platforms');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('作成済みプラットフォームを name 昇順で返す', async () => {
    await db.platform.createMany({
      data: [
        { name: 'テストPF-B', type: 'subscription' },
        { name: 'テストPF-A', type: 'purchase' }
      ]
    });
    const res = await request(app).get('/api/platforms');
    expect(res.status).toBe(200);
    const pfs = res.body.filter((p: { name: string }) => TEST_NAMES.includes(p.name));
    expect(pfs).toHaveLength(2);
    expect(pfs[0].name).toBe('テストPF-A');
    expect(pfs[1].name).toBe('テストPF-B');
  });

  it('各アイテムに usageCount フィールドが含まれる', async () => {
    await db.platform.create({ data: { name: 'テストPF-A', type: 'purchase' } });
    const res = await request(app).get('/api/platforms');
    expect(res.status).toBe(200);
    const pf = res.body.find((p: { name: string }) => p.name === 'テストPF-A');
    expect(pf).toBeDefined();
    expect(typeof pf.usageCount).toBe('number');
    expect(pf.usageCount).toBe(0);
  });

  it('各アイテムに iconPath と domains（昇順）が含まれる', async () => {
    await db.platform.create({
      data: {
        name: 'テストPF-A',
        type: 'purchase',
        iconPath: 'platforms/1/icon.png',
        // 登録順と昇順が食い違う並びで入れて、応答が昇順に揃うことを見る
        domains: { create: [{ domain: DOMAIN_C }, { domain: DOMAIN_A }] }
      }
    });
    const res = await request(app).get('/api/platforms');
    const pf = res.body.find((p: { name: string }) => p.name === 'テストPF-A');
    expect(pf.iconPath).toBe('platforms/1/icon.png');
    expect(pf.domains).toEqual([DOMAIN_A, DOMAIN_C]);
  });

  it('各アイテムに aliases（名前の昇順）が含まれ、未登録なら空配列', async () => {
    await db.platform.create({
      data: {
        name: 'テストPF-A',
        type: 'purchase',
        aliases: { create: [{ name: 'テスト旧名-う' }, { name: 'テスト旧名-あ' }] }
      }
    });
    await db.platform.create({ data: { name: 'テストPF-B', type: 'purchase' } });
    const res = await request(app).get('/api/platforms');
    const a = res.body.find((p: { name: string }) => p.name === 'テストPF-A');
    const b = res.body.find((p: { name: string }) => p.name === 'テストPF-B');
    expect(a.aliases).toEqual(['テスト旧名-あ', 'テスト旧名-う']);
    expect(b.aliases).toEqual([]);
  });

  it('ドメイン未登録なら domains は空配列・iconPath は null', async () => {
    await db.platform.create({ data: { name: 'テストPF-B', type: 'purchase' } });
    const res = await request(app).get('/api/platforms');
    const pf = res.body.find((p: { name: string }) => p.name === 'テストPF-B');
    expect(pf.domains).toEqual([]);
    expect(pf.iconPath).toBeNull();
  });
});

describe('POST /api/platforms', () => {
  it('別名として登録済みの名前は 409', async () => {
    await db.platform.create({
      data: { name: 'テストPF-A', type: 'purchase', aliases: { create: [{ name: 'テストPF-B' }] } }
    });
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: ' テストPF-B ', type: 'purchase' });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('その名前は別名として登録されています');
  });

  // 名前解決は name が先なので、他の行が拡張から受けた名前を name にすると、その名前の投函が黙ってこちらへ移る
  it('他の行の受けた名前（sourceName）と同じ名前は 409', async () => {
    await db.platform.create({
      data: { name: 'テストPF-A', type: 'purchase', provisional: true, sourceName: 'テストPF-src' }
    });
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: 'テストPF-src', type: 'purchase' });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('その名前は拡張から受けた名前として使われています');
    expect(await db.platform.findFirst({ where: { name: 'テストPF-src' } })).toBeNull();
  });

  it('別名と違う名前なら従来どおり作成できる', async () => {
    await db.platform.create({
      data: {
        name: 'テストPF-A',
        type: 'purchase',
        aliases: { create: [{ name: 'テスト旧名-x' }] }
      }
    });
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: 'テストPF-B', type: 'purchase' });
    expect(res.status).toBe(201);
  });
  it('name と type でプラットフォームを作成できる', async () => {
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: 'テストPF-A', type: 'purchase' });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('テストPF-A');
    expect(res.body.type).toBe('purchase');
    expect(res.body.id).toBeDefined();
  });

  it('type が subscription のとき作成できる', async () => {
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: 'テストPF-A', type: 'subscription' });
    expect(res.status).toBe(201);
    expect(res.body.type).toBe('subscription');
  });

  it('type が social_media のとき作成できる', async () => {
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: 'テストPF-A', type: 'social_media' });
    expect(res.status).toBe(201);
    expect(res.body.type).toBe('social_media');
  });

  it('name が未指定のとき 400 を返す', async () => {
    const res = await request(app).post('/api/platforms').send({ type: 'purchase' });
    expect(res.status).toBe(400);
  });

  it('type が未指定のとき 400 を返す', async () => {
    const res = await request(app).post('/api/platforms').send({ name: 'テストPF-A' });
    expect(res.status).toBe(400);
  });

  it('無効な type 値のとき 400 を返す', async () => {
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: 'テストPF-A', type: 'invalid' });
    expect(res.status).toBe(400);
  });

  it('同名のプラットフォームは 409 を返す', async () => {
    await db.platform.create({ data: { name: 'テストPF-A', type: 'purchase' } });
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: 'テストPF-A', type: 'subscription' });
    expect(res.status).toBe(409);
  });

  it('domains 付きで作成でき、昇順で返る', async () => {
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: 'テストPF-A', type: 'purchase', domains: [DOMAIN_C, DOMAIN_A] });
    expect(res.status).toBe(201);
    expect(res.body.domains).toEqual([DOMAIN_A, DOMAIN_C]);
    const saved = await db.platformDomain.findMany({
      where: { platform: { name: 'テストPF-A' } },
      orderBy: { domain: 'asc' }
    });
    expect(saved.map((d) => d.domain)).toEqual([DOMAIN_A, DOMAIN_C]);
  });

  it('domains 未指定なら空配列で作成される', async () => {
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: 'テストPF-A', type: 'purchase' });
    expect(res.status).toBe(201);
    expect(res.body.domains).toEqual([]);
  });

  it('URL を丸ごと渡してもホスト名に正規化される', async () => {
    const res = await request(app)
      .post('/api/platforms')
      .send({
        name: 'テストPF-A',
        type: 'purchase',
        domains: [`https://${DOMAIN_A}/shop/list?a=1`]
      });
    expect(res.status).toBe(201);
    expect(res.body.domains).toEqual([DOMAIN_A]);
  });

  it('正規化後に重複する入力は排除される', async () => {
    const res = await request(app)
      .post('/api/platforms')
      .send({
        name: 'テストPF-A',
        type: 'purchase',
        domains: [DOMAIN_A, `https://${DOMAIN_A}/x`, DOMAIN_A.toUpperCase()]
      });
    expect(res.status).toBe(201);
    expect(res.body.domains).toEqual([DOMAIN_A]);
  });

  it('ドメインとして解釈できない値は 400（どの値が不正か分かる）', async () => {
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: 'テストPF-A', type: 'purchase', domains: [DOMAIN_A, 'not a domain'] });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('not a domain');
  });

  it('domains が配列でなければ 400', async () => {
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: 'テストPF-A', type: 'purchase', domains: DOMAIN_A });
    expect(res.status).toBe(400);
  });

  it('他のプラットフォームが持つドメインは 409（衝突したドメインを含む）', async () => {
    await db.platform.create({
      data: { name: 'テストPF-B', type: 'purchase', domains: { create: [{ domain: DOMAIN_A }] } }
    });
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: 'テストPF-A', type: 'purchase', domains: [DOMAIN_A, DOMAIN_B] });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain(DOMAIN_A);
    // 衝突していない方は挙げない
    expect(res.body.error).not.toContain(DOMAIN_B);
    // 409 で弾いた以上プラットフォーム自体も作られない
    expect(await db.platform.findFirst({ where: { name: 'テストPF-A' } })).toBeNull();
  });
});

describe('PUT /api/platforms/:id', () => {
  it('他の行の別名と同じ名前への変更は 409', async () => {
    const a = await db.platform.create({ data: { name: 'テストPF-A', type: 'purchase' } });
    await db.platform.create({
      data: { name: 'テストPF-B', type: 'purchase', aliases: { create: [{ name: 'テストPF-C' }] } }
    });
    const res = await request(app).put(`/api/platforms/${a.id}`).send({ name: 'テストPF-C' });
    expect(res.status).toBe(409);
  });

  it('他の行の受けた名前と同じ名前への変更は 409、自分の受けた名前へ戻すのは通る', async () => {
    const a = await db.platform.create({
      data: {
        name: 'テストPF-A',
        type: 'purchase',
        provisional: true,
        sourceName: 'テストPF-a-src'
      }
    });
    await db.platform.create({
      data: { name: 'テストPF-B', type: 'purchase', sourceName: 'テストPF-b-src' }
    });
    const other = await request(app).put(`/api/platforms/${a.id}`).send({ name: 'テストPF-b-src' });
    expect(other.status).toBe(409);
    const own = await request(app).put(`/api/platforms/${a.id}`).send({ name: 'テストPF-a-src' });
    expect(own.status).toBe(200);
  });

  it('自分自身の別名と同じ名前への変更は通る', async () => {
    const a = await db.platform.create({
      data: { name: 'テストPF-A', type: 'purchase', aliases: { create: [{ name: 'テストPF-C' }] } }
    });
    const res = await request(app).put(`/api/platforms/${a.id}`).send({ name: 'テストPF-C' });
    expect(res.status).toBe(200);
  });

  it('name 未指定の更新は別名チェックの対象外', async () => {
    const a = await db.platform.create({ data: { name: 'テストPF-A', type: 'purchase' } });
    const res = await request(app).put(`/api/platforms/${a.id}`).send({ type: 'subscription' });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([]);
  });

  it('name を更新できる', async () => {
    const pf = await db.platform.create({ data: { name: 'テストPF-A', type: 'purchase' } });
    const res = await request(app).put(`/api/platforms/${pf.id}`).send({ name: 'テストPF-B' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('テストPF-B');
    // テストPF-B も cleanup 対象に含まれるので問題なし
  });

  it('type を更新できる', async () => {
    const pf = await db.platform.create({ data: { name: 'テストPF-A', type: 'purchase' } });
    const res = await request(app).put(`/api/platforms/${pf.id}`).send({ type: 'subscription' });
    expect(res.status).toBe(200);
    expect(res.body.type).toBe('subscription');
  });

  it('アイコンを外す（iconPath を null にする）とファイルも消える', async () => {
    const pf = await db.platform.create({ data: { name: 'テストPF-A', type: 'purchase' } });
    expect((await postIcon(pf.id, await makeTestPng())).status).toBe(200);

    const res = await request(app).put(`/api/platforms/${pf.id}`).send({ iconPath: null });
    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(tmpDataDir, 'platforms', String(pf.id)))).toBe(false);
  });

  it('統合で別 id のディレクトリから引き継いだアイコンを外すと、そのファイルも消える', async () => {
    const otherDir = path.join(tmpDataDir, 'platforms', '9999');
    fs.mkdirSync(otherDir, { recursive: true });
    fs.writeFileSync(path.join(otherDir, 'icon-aaaaaaaaaaaa.png'), 'x');
    const pf = await db.platform.create({
      data: {
        name: 'テストPF-A',
        type: 'purchase',
        iconPath: 'platforms/9999/icon-aaaaaaaaaaaa.png'
      }
    });

    const res = await request(app).put(`/api/platforms/${pf.id}`).send({ iconPath: null });
    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(otherDir, 'icon-aaaaaaaaaaaa.png'))).toBe(false);
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app).put('/api/platforms/99999').send({ name: 'test' });
    expect(res.status).toBe(404);
  });

  it('domains を渡すと全置換される', async () => {
    const pf = await db.platform.create({
      data: { name: 'テストPF-A', type: 'purchase', domains: { create: [{ domain: DOMAIN_A }] } }
    });
    const res = await request(app)
      .put(`/api/platforms/${pf.id}`)
      .send({ domains: [DOMAIN_B] });
    expect(res.status).toBe(200);
    expect(res.body.domains).toEqual([DOMAIN_B]);
    const saved = await db.platformDomain.findMany({ where: { platformId: pf.id } });
    expect(saved.map((d) => d.domain)).toEqual([DOMAIN_B]);
  });

  it('domains 未指定なら既存のドメインを消さない', async () => {
    const pf = await db.platform.create({
      data: { name: 'テストPF-A', type: 'purchase', domains: { create: [{ domain: DOMAIN_A }] } }
    });
    const res = await request(app).put(`/api/platforms/${pf.id}`).send({ name: 'テストPF-B' });
    expect(res.status).toBe(200);
    expect(res.body.domains).toEqual([DOMAIN_A]);
  });

  it('空配列を渡すとドメインをクリアできる', async () => {
    const pf = await db.platform.create({
      data: { name: 'テストPF-A', type: 'purchase', domains: { create: [{ domain: DOMAIN_A }] } }
    });
    const res = await request(app).put(`/api/platforms/${pf.id}`).send({ domains: [] });
    expect(res.status).toBe(200);
    expect(res.body.domains).toEqual([]);
    expect(await db.platformDomain.count({ where: { platformId: pf.id } })).toBe(0);
  });

  it('自分が既に持つドメインを送り直しても 409 にならない', async () => {
    const pf = await db.platform.create({
      data: { name: 'テストPF-A', type: 'purchase', domains: { create: [{ domain: DOMAIN_A }] } }
    });
    const res = await request(app)
      .put(`/api/platforms/${pf.id}`)
      .send({ domains: [DOMAIN_A, DOMAIN_B] });
    expect(res.status).toBe(200);
    expect(res.body.domains).toEqual([DOMAIN_A, DOMAIN_B]);
  });

  it('他のプラットフォームが持つドメインは 409（衝突したドメインを含む）', async () => {
    const [target] = await Promise.all([
      db.platform.create({ data: { name: 'テストPF-A', type: 'purchase' } }),
      db.platform.create({
        data: { name: 'テストPF-B', type: 'purchase', domains: { create: [{ domain: DOMAIN_C }] } }
      })
    ]);
    const res = await request(app)
      .put(`/api/platforms/${target.id}`)
      .send({ domains: [DOMAIN_C] });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain(DOMAIN_C);
  });

  it('ドメインとして解釈できない値は 400', async () => {
    const pf = await db.platform.create({ data: { name: 'テストPF-A', type: 'purchase' } });
    const res = await request(app)
      .put(`/api/platforms/${pf.id}`)
      .send({ domains: ['ftp://example.com'] });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('ftp://example.com');
  });

  it('iconPath を null に更新できる（アイコン削除）', async () => {
    const pf = await db.platform.create({
      data: { name: 'テストPF-A', type: 'purchase', iconPath: 'platforms/1/icon.png' }
    });
    const res = await request(app).put(`/api/platforms/${pf.id}`).send({ iconPath: null });
    expect(res.status).toBe(200);
    expect(res.body.iconPath).toBeNull();
  });
});

describe('DELETE /api/platforms/:id', () => {
  it('使用件数 0 のプラットフォームを削除できる', async () => {
    const pf = await db.platform.create({ data: { name: 'テストPF-C', type: 'purchase' } });
    const res = await request(app).delete(`/api/platforms/${pf.id}`);
    expect(res.status).toBe(200);
    const found = await db.platform.findUnique({ where: { id: pf.id } });
    expect(found).toBeNull();
  });

  it('削除するとアイコンのファイルとディレクトリも消える', async () => {
    const pf = await db.platform.create({ data: { name: 'テストPF-C', type: 'purchase' } });
    expect((await postIcon(pf.id, await makeTestPng())).status).toBe(200);

    expect((await request(app).delete(`/api/platforms/${pf.id}`)).status).toBe(200);
    expect(fs.existsSync(path.join(tmpDataDir, 'platforms', String(pf.id)))).toBe(false);
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app).delete('/api/platforms/99999');
    expect(res.status).toBe(404);
  });

  it('削除するとドメインも一緒に消える', async () => {
    const pf = await db.platform.create({
      data: { name: 'テストPF-C', type: 'purchase', domains: { create: [{ domain: DOMAIN_A }] } }
    });
    const res = await request(app).delete(`/api/platforms/${pf.id}`);
    expect(res.status).toBe(200);
    expect(await db.platformDomain.count({ where: { domain: DOMAIN_A } })).toBe(0);
  });

  // 受け皿の行は Cascade で消えるが、行ごとの画像のディレクトリは DB の外にあるので一緒に消す
  it('削除するとクリエイターのプロフィールの受け皿の画像も消える', async () => {
    const pf = await db.platform.create({ data: { name: 'テストPF-C', type: 'subscription' } });
    const saved = await saveProfileImage(tmpDataDir, pf.id, 'creator-1', 'icon', {
      bytes: await makeTestPng(),
      format: 'png'
    });
    await db.collectedCreatorProfile.create({
      data: {
        platformId: pf.id,
        creatorExternalId: 'creator-1',
        name: '月白ほたる',
        iconPath: saved.path,
        lastSeenAt: new Date()
      }
    });
    const rowDir = path.dirname(path.join(tmpDataDir, saved.path));
    expect(fs.existsSync(rowDir)).toBe(true);

    const res = await request(app).delete(`/api/platforms/${pf.id}`);

    expect(res.status).toBe(200);
    expect(await db.collectedCreatorProfile.count({ where: { platformId: pf.id } })).toBe(0);
    expect(fs.existsSync(rowDir)).toBe(false);
  });

  it('削除するとパブリッシャーのプロフィールの受け皿の画像も消える', async () => {
    const pf = await db.platform.create({ data: { name: 'テストPF-C', type: 'purchase' } });
    const saved = await savePublisherProfileImage(tmpDataDir, pf.id, 'circle-1', 'icon', {
      bytes: await makeTestPng(),
      format: 'png'
    });
    await db.collectedPublisherProfile.create({
      data: {
        platformId: pf.id,
        publisherExternalId: 'circle-1',
        name: 'サークル',
        iconPath: saved.path,
        lastSeenAt: new Date()
      }
    });
    const rowDir = path.dirname(path.join(tmpDataDir, saved.path));
    expect(fs.existsSync(rowDir)).toBe(true);

    const res = await request(app).delete(`/api/platforms/${pf.id}`);

    expect(res.status).toBe(200);
    expect(await db.collectedPublisherProfile.count({ where: { platformId: pf.id } })).toBe(0);
    expect(fs.existsSync(rowDir)).toBe(false);
  });

  it('削除すると届いたプランの受け皿の画像も消え、他のプラットフォームの分は残る', async () => {
    const pf = await db.platform.create({ data: { name: 'テストPF-C', type: 'subscription' } });
    const other = await db.platform.create({ data: { name: 'テストPF-B', type: 'subscription' } });
    const mk = async (platformId: number, planExt: string) => {
      const saved = await savePlanImage(tmpDataDir, platformId, 'creator-1', planExt, {
        bytes: await makeTestPng(),
        format: 'png'
      });
      await db.collectedPlan.create({
        data: {
          platformId,
          creatorExternalId: 'creator-1',
          creatorName: '支払先',
          planExternalId: planExt,
          name: planExt,
          fee: 500,
          currency: 'JPY',
          position: 0,
          lastSeenAt: new Date(),
          imagePath: saved.path,
          imageHash: saved.sha256
        }
      });
      return path.join(tmpDataDir, saved.path);
    };
    const a1 = await mk(pf.id, 'p1');
    const a2 = await mk(pf.id, 'p2');
    const keep = await mk(other.id, 'p1');

    const res = await request(app).delete(`/api/platforms/${pf.id}`);

    expect(res.status).toBe(200);
    expect(fs.existsSync(a1)).toBe(false);
    expect(fs.existsSync(a2)).toBe(false);
    expect(fs.existsSync(keep)).toBe(true);
  });
});

describe('POST /api/platforms/:id/icon', () => {
  it('アイコンをアップロードして iconPath を更新する（形式は維持される）', async () => {
    const pf = await db.platform.create({ data: { name: 'テストPF-A', type: 'purchase' } });
    const png = await makeTestPng();
    const res = await request(app)
      .post(`/api/platforms/${pf.id}/icon`)
      .set('Content-Type', 'application/octet-stream')
      .send(png);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const updated = await db.platform.findUnique({ where: { id: pf.id } });
    // ファイル名は内容ハッシュ入り（差し替えると URL の鍵が変わり、古い画像をキャッシュから出さない）
    expect(updated?.iconPath).toMatch(new RegExp(`^platforms/${pf.id}/icon-[0-9a-f]{12}\\.png$`));
    expect(fs.existsSync(path.join(tmpDataDir, updated?.iconPath as string))).toBe(true);
  });

  it('差し替えるとパスが変わり、古いファイル（固定名の icon.png を含む）が消える', async () => {
    const pf = await db.platform.create({ data: { name: 'テストPF-A', type: 'purchase' } });
    // 従来の固定名で保存されていたアイコン
    const dir = path.join(tmpDataDir, 'platforms', String(pf.id));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'icon.png'), 'legacy');
    await db.platform.update({
      where: { id: pf.id },
      data: { iconPath: `platforms/${pf.id}/icon.png` }
    });

    const first = await postIcon(pf.id, await makeTestPng(9));
    const second = await postIcon(pf.id, await makeTestPng(200));
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const after = await db.platform.findUnique({ where: { id: pf.id } });
    expect(after?.iconPath).not.toBe(`platforms/${pf.id}/icon.png`);
    // 残るのは DB が指す新しい 1 枚だけ
    expect(fs.readdirSync(dir)).toEqual([path.basename(after?.iconPath as string)]);
  });

  it('同じ画像を登録し直しても消えない（同名のファイルを keep で守る）', async () => {
    const pf = await db.platform.create({ data: { name: 'テストPF-A', type: 'purchase' } });
    const png = await makeTestPng();
    await postIcon(pf.id, png);
    const first = await db.platform.findUnique({ where: { id: pf.id } });
    await postIcon(pf.id, png);
    const again = await db.platform.findUnique({ where: { id: pf.id } });

    expect(again?.iconPath).toBe(first?.iconPath);
    expect(fs.existsSync(path.join(tmpDataDir, again?.iconPath as string))).toBe(true);
  });

  it('DB 更新に失敗したときは古いファイルを残す（新ファイル → DB 更新 → 古いファイル削除の順）', async () => {
    const pf = await db.platform.create({ data: { name: 'テストPF-A', type: 'purchase' } });
    await postIcon(pf.id, await makeTestPng(9));
    const before = await db.platform.findUnique({ where: { id: pf.id } });
    vi.spyOn(db.platform, 'update').mockRejectedValueOnce(new Error('db down'));

    const res = await postIcon(pf.id, await makeTestPng(200));

    expect(res.status).toBe(500);
    // DB はまだ古いファイルを指しているので、指す先が消えてはいけない
    const after = await db.platform.findUnique({ where: { id: pf.id } });
    expect(after?.iconPath).toBe(before?.iconPath);
    expect(fs.existsSync(path.join(tmpDataDir, before?.iconPath as string))).toBe(true);
  });

  it('画像として解釈できないバイト列は 400 を返す', async () => {
    const pf = await db.platform.create({ data: { name: 'テストPF-A', type: 'purchase' } });
    const res = await request(app)
      .post(`/api/platforms/${pf.id}/icon`)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('fake image data'));
    expect(res.status).toBe(400);
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app)
      .post('/api/platforms/99999/icon')
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('x'));
    expect(res.status).toBe(404);
  });
});

describe('請求の区切り（billingPeriod）', () => {
  it('省略すると支払日から 1 か月（rolling）で作られ、GET にも出る', async () => {
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: `${TEST_PREFIX}A`, type: 'subscription' });
    expect(res.status).toBe(201);
    expect(res.body.billingPeriod).toBe('rolling');
    const list = await request(app).get('/api/platforms');
    expect(list.body.find((p: { id: number }) => p.id === res.body.id).billingPeriod).toBe(
      'rolling'
    );
  });

  it('月末締め（monthEnd）を指定して作れる', async () => {
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: `${TEST_PREFIX}A`, type: 'subscription', billingPeriod: 'monthEnd' });
    expect(res.status).toBe(201);
    expect(res.body.billingPeriod).toBe('monthEnd');
  });

  it('PUT で切り替えられ、省略すると今の方式のまま', async () => {
    const created = await request(app)
      .post('/api/platforms')
      .send({ name: `${TEST_PREFIX}A`, type: 'subscription' });
    const updated = await request(app)
      .put(`/api/platforms/${created.body.id}`)
      .send({ billingPeriod: 'monthEnd' });
    expect(updated.status).toBe(200);
    expect(updated.body.billingPeriod).toBe('monthEnd');
    const renamed = await request(app)
      .put(`/api/platforms/${created.body.id}`)
      .send({ name: `${TEST_PREFIX}B` });
    expect(renamed.body.billingPeriod).toBe('monthEnd');
  });

  it('知らない方式は POST / PUT とも 400 で、何も書かない', async () => {
    const bad = await request(app)
      .post('/api/platforms')
      .send({ name: `${TEST_PREFIX}A`, type: 'subscription', billingPeriod: 'weekly' });
    expect(bad.status).toBe(400);
    expect(await db.platform.count({ where: { name: `${TEST_PREFIX}A` } })).toBe(0);

    const created = await request(app)
      .post('/api/platforms')
      .send({ name: `${TEST_PREFIX}B`, type: 'subscription' });
    const put = await request(app)
      .put(`/api/platforms/${created.body.id}`)
      .send({ billingPeriod: 'weekly' });
    expect(put.status).toBe(400);
    expect((await db.platform.findUnique({ where: { id: created.body.id } }))?.billingPeriod).toBe(
      'rolling'
    );
  });
});

describe('仮登録（provisional / sourceName）', () => {
  it('GET の各行に provisional と sourceName が載る', async () => {
    await db.platform.create({
      data: {
        name: `${TEST_PREFIX}A`,
        type: 'purchase',
        provisional: true,
        sourceName: `${TEST_PREFIX}src-A`
      }
    });
    await db.platform.create({ data: { name: `${TEST_PREFIX}B`, type: 'purchase' } });
    const res = await request(app).get('/api/platforms');
    const a = res.body.find((p: { name: string }) => p.name === `${TEST_PREFIX}A`);
    const b = res.body.find((p: { name: string }) => p.name === `${TEST_PREFIX}B`);
    expect(a.provisional).toBe(true);
    expect(a.sourceName).toBe(`${TEST_PREFIX}src-A`);
    expect(b.provisional).toBe(false);
    expect(b.sourceName).toBeNull();
  });

  it('PUT { provisional: false } で確認済みになり、GET でも消えている', async () => {
    const pf = await db.platform.create({
      data: { name: `${TEST_PREFIX}A`, type: 'purchase', provisional: true }
    });
    const put = await request(app).put(`/api/platforms/${pf.id}`).send({ provisional: false });
    expect(put.status).toBe(200);
    expect(put.body.provisional).toBe(false);
    const list = await request(app).get('/api/platforms');
    expect(list.body.find((p: { id: number }) => p.id === pf.id).provisional).toBe(false);
  });

  it('PUT { provisional: true } は 400 で何も書かない', async () => {
    const pf = await db.platform.create({ data: { name: `${TEST_PREFIX}A`, type: 'purchase' } });
    const put = await request(app).put(`/api/platforms/${pf.id}`).send({ provisional: true });
    expect(put.status).toBe(400);
    expect((await db.platform.findUnique({ where: { id: pf.id } }))?.provisional).toBe(false);
  });

  it('PUT の provisional が boolean でなければ 400', async () => {
    const pf = await db.platform.create({
      data: { name: `${TEST_PREFIX}A`, type: 'purchase', provisional: true }
    });
    const put = await request(app).put(`/api/platforms/${pf.id}`).send({ provisional: 'false' });
    expect(put.status).toBe(400);
    expect((await db.platform.findUnique({ where: { id: pf.id } }))?.provisional).toBe(true);
  });

  it('provisional を省略した PUT は仮登録のまま', async () => {
    const pf = await db.platform.create({
      data: { name: `${TEST_PREFIX}A`, type: 'purchase', provisional: true }
    });
    const put = await request(app)
      .put(`/api/platforms/${pf.id}`)
      .send({ name: `${TEST_PREFIX}B` });
    expect(put.body.provisional).toBe(true);
  });
});

describe('別名（aliases）', () => {
  const N = (s: string) => `${TEST_PREFIX}${s}`;
  const mk = (name: string, extra: { sourceName?: string; aliases?: string[] } = {}) =>
    db.platform.create({
      data: {
        name,
        ...(extra.sourceName && { sourceName: extra.sourceName }),
        ...(extra.aliases && { aliases: { create: extra.aliases.map((a) => ({ name: a })) } })
      }
    });
  const put = (id: number, body: object) => request(app).put(`/api/platforms/${id}`).send(body);
  const aliasesOf = async (id: number) =>
    (await db.platformAlias.findMany({ where: { platformId: id }, orderBy: { name: 'asc' } })).map(
      (a) => a.name
    );

  it('PUT: aliases 省略は現状維持', async () => {
    const pf = await mk(N('A'), { aliases: [N('x')] });
    const res = await put(pf.id, { type: 'purchase' });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([N('x')]);
  });

  it('PUT: [] は全消し', async () => {
    const pf = await mk(N('A'), { aliases: [N('x')] });
    const res = await put(pf.id, { aliases: [] });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([]);
    expect(await aliasesOf(pf.id)).toEqual([]);
  });

  it('PUT: 配列は置き換え（応答は昇順）', async () => {
    const pf = await mk(N('A'), { aliases: [N('x')] });
    const res = await put(pf.id, { aliases: [N('z'), N('y')] });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([N('y'), N('z')]);
    expect(await aliasesOf(pf.id)).toEqual([N('y'), N('z')]);
  });

  it('PUT: trim + NFC し、重複を畳む', async () => {
    const pf = await mk(N('A'));
    const nfd = 'が'; // か + 結合濁点
    const res = await put(pf.id, { aliases: [`  ${N('y')} `, N('y'), nfd] });
    expect(res.status).toBe(200);
    expect(await aliasesOf(pf.id)).toEqual([N('y'), 'が'].sort());
  });

  it('PUT: 101 字・51 件は 400 で何も書かない', async () => {
    const pf = await mk(N('A'), { aliases: [N('x')] });
    expect((await put(pf.id, { aliases: ['あ'.repeat(101)] })).status).toBe(400);
    const many = Array.from({ length: 51 }, (_, i) => `${N('m')}${i}`);
    expect((await put(pf.id, { aliases: many })).status).toBe(400);
    expect(await aliasesOf(pf.id)).toEqual([N('x')]);
  });

  it('PUT: 自分の名前と同じ別名は 409（name も変えるなら新しい名前で見る）', async () => {
    const pf = await mk(N('A'));
    expect((await put(pf.id, { aliases: [N('A')] })).status).toBe(409);
    expect((await put(pf.id, { name: N('B'), aliases: [N('B')] })).status).toBe(409);
  });

  it('PUT: 他の行の name / 別名 / sourceName と同じ別名は各 409', async () => {
    const pf = await mk(N('A'));
    await mk(N('O'), { sourceName: N('src'), aliases: [N('oa')] });
    expect((await put(pf.id, { aliases: [N('O')] })).status).toBe(409);
    expect((await put(pf.id, { aliases: [N('oa')] })).status).toBe(409);
    expect((await put(pf.id, { aliases: [N('src')] })).status).toBe(409);
    expect(await aliasesOf(pf.id)).toEqual([]);
  });

  it('PUT: 自分の sourceName と同じ別名は黙って落ちる', async () => {
    const pf = await mk(N('A'), { sourceName: N('mine') });
    const res = await put(pf.id, { aliases: [N('mine'), N('y')] });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([N('y')]);
  });

  it('PUT: 改名と同時に旧名を別名へ移せる', async () => {
    const pf = await mk(N('A'));
    const res = await put(pf.id, { name: N('B'), aliases: [N('A')] });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe(N('B'));
    expect(res.body.aliases).toEqual([N('A')]);
  });

  it('PUT: 別名を消すと findPlatformByName で引けなくなる', async () => {
    const pf = await mk(N('A'), { aliases: [N('x')] });
    expect((await findPlatformByName(db, N('x')))?.id).toBe(pf.id);
    await put(pf.id, { aliases: [] });
    expect(await findPlatformByName(db, N('x'))).toBeNull();
  });

  it('POST: aliases を受けて応答に入る', async () => {
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: N('P'), type: 'purchase', aliases: [N('z'), N('y')] });
    expect(res.status).toBe(201);
    expect(res.body.aliases).toEqual([N('y'), N('z')]);
    expect(await aliasesOf(res.body.id)).toEqual([N('y'), N('z')]);
  });

  it('POST: 検証が効く（自分の名前と同じ別名は 409 で作らない）', async () => {
    const res = await request(app)
      .post('/api/platforms')
      .send({ name: N('P'), type: 'purchase', aliases: [N('P')] });
    expect(res.status).toBe(409);
    expect(await db.platform.count({ where: { name: N('P') } })).toBe(0);
  });
});
