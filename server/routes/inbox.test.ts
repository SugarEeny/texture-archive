// @vitest-environment node
/**
 * 採録の受け皿（`POST /inbox/collected`）の結合テスト。
 *
 * saveCollected.test.ts が保存ロジック単体を見るのに対し、こちらは express に
 * ルーターを載せて **HTTP の見え方**（ステータスコードと 400 のボディ）を固定する。
 * 送り主は人ではなくブラウザ拡張のサイトモジュールなので、「弾かれたこと」だけでなく
 * 「どの項目がなぜ弾かれたか」が機械可読で返ることまでが仕様。
 *
 * `createTestApp` を使わず express を手組みするのは、あちらが errorHandler を
 * ルータより先に登録しており HttpError の status を検証できないため。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { createInboxRouter, COLLECTED_LIST_LIMITS } from './inbox';
import { COLLECTED_LIMITS } from '../helpers/inbox/collectedSchema';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';
import { INBOX_FILE_STALE_MS } from '../helpers/storage/usage/inboxFileLeftovers';
import { markUploadStart, resetUploadActivityForTest } from '../helpers/inbox/files/uploadActivity';

// platform を deleteMany するため専用 numbered DB を使う（共有 test.db だと他テストと並列衝突する）
const testDbPath = path.resolve(__dirname, '../../prisma/test119.db');
const db = createDb(`file:${testDbPath}`);
// 実 data/ を指すとユーザーの実データを触るため隔離する（authIntegration.test.ts と同じ理由）
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-'));

const PLATFORM = 'テストプラットフォーム'.normalize('NFC');
const EXTERNAL_ID = 'X0001';
const PURCHASED_AT = '2026-01-25T15:06:00+09:00';
/** 応答に混ざっていないことを文字列で探すための金額。採番された id に含まれない長い桁にする */
const PURCHASE_AMOUNT = 87654321;

const app = express();
// **本番と同じ上限にする**。server/index.ts は /api/inbox にだけ 2mb の parser を
// 先置きしており（サムネイルを base64 で運ぶため）、既定の 100kb のままここを組むと
// 「スキーマが 400 で弾くはずの大きさ」が body-parser の 413 にすり替わって、
// 検証したい層に届かない
app.use(express.json({ limit: '2mb' }));
app.use(stubAuth());
app.use('/api', createInboxRouter(db, dataDir));
// HttpError を { error: メッセージ, ...extra } の JSON に変換する（本番の server/index.ts と同じ）
app.use(errorHandler);

/** 不正な封筒（未知キー・欠けた必須項目）も送るので、型を付けず素の JSON として組む */
type Body = Record<string, unknown>;

function payload(over: Body = {}): Body {
  return { title: '採録した作品', creators: [], tagNames: [], ...over };
}

function envelope(over: Body = {}): Body {
  return {
    platform: PLATFORM,
    externalId: EXTERNAL_ID,
    url: 'https://example.com/work/X0001',
    moduleVersion: 3,
    collectedAt: '2026-08-23T01:02:03.000Z',
    missing: [],
    payload: payload(),
    ...over
  };
}

/** 買った事実。3項目とも必須なので既定値を持たせて over で個別に上書きする */
function purchase(over: Body = {}): Body {
  return { purchasedAt: PURCHASED_AT, price: PURCHASE_AMOUNT, currency: 'JPY', ...over };
}

const post = (body: Body) => request(app).post('/api/inbox/collected').send(body);

const row = (id: number) => db.collectedMetadata.findUniqueOrThrow({ where: { id } });

/** zod の issue のうち、テストで見るのは「どの項目か」だけ */
const issuePaths = (body: { issues?: Array<{ path?: unknown[] }> }): string =>
  JSON.stringify(body.issues?.map((i) => i.path) ?? []);

beforeEach(async () => {
  resetUploadActivityForTest();
  await db.collectedMetadata.deleteMany();
  // content は platform を Restrict で参照するので、先に消さないと platform.deleteMany が失敗する
  await db.priceRecord.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
  await db.platform.create({ data: { name: PLATFORM } });
  // db push 直後の DB はマスタが空なので、FK が要求するものはここで用意する
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('POST /api/inbox/collected', () => {
  it('有効な封筒は 201 で新規に記録される', async () => {
    const res = await post(envelope({ payload: payload({ tagNames: ['連載'] }) }));

    expect(res.status).toBe(201);
    expect(res.body.outcome).toBe('created');
    expect(await db.collectedMetadata.count()).toBe(1);
    const saved = await row(res.body.id);
    expect(saved.externalId).toBe(EXTERNAL_ID);
    expect(JSON.parse(saved.payload)).toMatchObject({ title: '採録した作品', tagNames: ['連載'] });
  });

  it('ageRating / workFormat 付きの投函は表記のまま保存される', async () => {
    const res = await post(
      envelope({ payload: payload({ ageRating: '全年齢', workFormat: 'ボイス・ASMR' }) })
    );

    expect(res.status).toBe(201);
    const saved = JSON.parse((await row(res.body.id)).payload);
    expect(saved.ageRating).toBe('全年齢');
    expect(saved.workFormat).toBe('ボイス・ASMR');
  });

  it('同じ (platform, externalId) の再投函は 200 / updated で、行を増やさない', async () => {
    const first = await post(envelope());
    expect(first.status).toBe(201);

    // 201 と 200 を分けているのは、拡張が「新しく溜まったのか上書きなのか」を
    // ステータスだけで判別できるようにするため
    const second = await post(
      envelope({ payload: payload({ title: '改題後' }), moduleVersion: 4 })
    );

    expect(second.status).toBe(200);
    expect(second.body.outcome).toBe('updated');
    expect(second.body.id).toBe(first.body.id);
    expect(await db.collectedMetadata.count()).toBe(1);
    expect(JSON.parse((await row(second.body.id)).payload).title).toBe('改題後');
  });

  it('壊れた採録（missing 非空）は 200 / kept で、成功した既存行を潰さない', async () => {
    const first = await post(envelope());
    expect(first.status).toBe(201);

    const broken = await post(
      envelope({ missing: ['title'], payload: payload({ title: undefined }) })
    );

    // 受け取り自体は成功しているので 4xx ではない。採用しなかったことは outcome で伝える
    expect(broken.status).toBe(200);
    expect(broken.body.outcome).toBe('kept');
    expect(broken.body.id).toBe(first.body.id);
    expect(await db.collectedMetadata.count()).toBe(1);
    const saved = await row(first.body.id);
    expect(saved.missing).toBe('[]');
    expect(JSON.parse(saved.payload).title).toBe('採録した作品');
  });

  it('未登録の platform 名は仮登録して 201 で受け、応答に platformProvisional: true を付ける', async () => {
    const res = await post(envelope({ platform: '知らないサイト' }));

    expect(res.status).toBe(201);
    expect(res.body.platformProvisional).toBe(true);
    const p = await db.platform.findUniqueOrThrow({ where: { name: '知らないサイト' } });
    expect(p).toMatchObject({
      provisional: true,
      sourceName: '知らないサイト',
      type: 'purchase'
    });
    expect(await db.collectedMetadata.count()).toBe(1);
    await db.collectedMetadata.deleteMany();
    await db.platform.delete({ where: { id: p.id } });
  });

  it('登録済みの platform なら platformProvisional を出さない', async () => {
    const res = await post(envelope());
    expect(res.status).toBe(201);
    expect(res.body).not.toHaveProperty('platformProvisional');
  });
});

describe('POST /api/inbox/collected - files（実体ファイルの宣言）', () => {
  // 検証・束の入れ替え規則の詳細は declareFileSet.test.ts が網羅する。
  // ここでは HTTP の応答に配線されていること（付く/付かない）だけを見る
  const filesDeclaration = {
    kind: 'images',
    items: [{ bytes: 100, sha256: 'a'.repeat(64) }]
  };

  it('files が無い封筒の応答には files キーが付かない（今までと完全に同じ）', async () => {
    const res = await post(envelope());

    expect(res.status).toBe(201);
    expect('files' in res.body).toBe(false);
  });

  it('files 付きの封筒は応答に files が付く（束を新規作成 = pending）', async () => {
    const res = await post(envelope({ files: filesDeclaration }));

    expect(res.status).toBe(201);
    expect(res.body.files).toMatchObject({ outcome: 'pending', remaining: [0] });
    expect(typeof res.body.files.setId).toBe('number');
    expect(await db.collectedFileSet.count()).toBe(1);
  });

  it('files を配列で宣言すると、応答の files も配列（宣言と同じ順に kind 付き）', async () => {
    const res = await post(
      envelope({
        files: [
          filesDeclaration,
          { kind: 'audio', items: [{ bytes: 50, sha256: 'b'.repeat(64), name: '特典.wav' }] }
        ]
      })
    );

    expect(res.status).toBe(201);
    expect(Array.isArray(res.body.files)).toBe(true);
    expect(res.body.files).toHaveLength(2);
    expect(res.body.files[0]).toMatchObject({ kind: 'images', outcome: 'pending', remaining: [0] });
    expect(res.body.files[1]).toMatchObject({ kind: 'audio', outcome: 'pending', remaining: [0] });
    expect(await db.collectedFileSet.count({ where: { collectedId: res.body.id } })).toBe(2);
  });

  it('配列の kind が重複すれば 400 で、採録も保存しない', async () => {
    const res = await post(envelope({ files: [filesDeclaration, filesDeclaration] }));

    expect(res.status).toBe(400);
    expect(await db.collectedMetadata.count()).toBe(0);
    expect(await db.collectedFileSet.count()).toBe(0);
  });

  it('配列が 6 件以上なら 400（採録も保存しない）', async () => {
    const six = ['images', 'text', 'audio', 'video', 'other', 'images'].map((kind) => ({
      kind,
      items: [{ bytes: 10, sha256: 'a'.repeat(64) }]
    }));

    const res = await post(envelope({ files: six }));

    expect(res.status).toBe(400);
    expect(await db.collectedMetadata.count()).toBe(0);
  });

  it('空の配列は 400', async () => {
    const res = await post(envelope({ files: [] }));
    expect(res.status).toBe(400);
  });

  // declareFileSet のディスク空き判定（disk-full）が配線されていることだけを見る。
  // 判定そのものの詳細は declareFileSet.test.ts が網羅する
  it('ディスクの空きが足りなければ files.outcome が disk-full になり、採録行は保存済みのまま201', async () => {
    const diskFullApp = express();
    diskFullApp.use(express.json({ limit: '2mb' }));
    diskFullApp.use(stubAuth());
    diskFullApp.use(
      '/api',
      createInboxRouter(db, dataDir, undefined, { getFreeBytes: async () => 0 })
    );
    diskFullApp.use(errorHandler);

    const res = await request(diskFullApp)
      .post('/api/inbox/collected')
      .send(envelope({ files: filesDeclaration }));

    expect(res.status).toBe(201);
    expect(res.body.files).toEqual({ outcome: 'disk-full' });
    expect(await db.collectedMetadata.count({ where: { id: res.body.id } })).toBe(1);
    expect(await db.collectedFileSet.count({ where: { collectedId: res.body.id } })).toBe(0);
  });
});

describe('POST /api/inbox/collected - purchase（買った事実）', () => {
  it('purchase 付きの新規投函は 201 で、応答の purchase が created になる', async () => {
    const res = await post(envelope({ purchase: purchase() }));

    expect(res.status).toBe(201);
    expect(res.body.outcome).toBe('created');
    expect(res.body.purchase).toBe('created');
    const saved = await row(res.body.id);
    expect(Number(saved.price)).toBe(PURCHASE_AMOUNT);
    expect(saved.currency).toBe('JPY');
  });

  it('purchase の無い投函は応答の purchase が none', async () => {
    const res = await post(envelope());

    expect(res.body.purchase).toBe('none');
  });

  it('2回目の purchase 付き投函は updated になる', async () => {
    await post(envelope({ purchase: purchase() }));

    const res = await post(envelope({ purchase: purchase({ price: 999 }) }));

    expect(res.body.purchase).toBe('updated');
    const saved = await row(res.body.id);
    expect(Number(saved.price)).toBe(999);
  });

  it('outcome が kept（壊れた採録）でも purchase は無条件で書かれる', async () => {
    const first = await post(envelope({ purchase: purchase() }));
    expect(first.status).toBe(201);

    const res = await post(
      envelope({
        missing: ['title'],
        payload: payload({ title: undefined }),
        purchase: purchase({ price: 2000 })
      })
    );

    expect(res.status).toBe(200);
    expect(res.body.outcome).toBe('kept');
    expect(res.body.purchase).toBe('updated');
    const saved = await row(first.body.id);
    // 姿は据え置き、購入だけ書かれた
    expect(JSON.parse(saved.payload).title).toBe('採録した作品');
    expect(Number(saved.price)).toBe(2000);
  });

  it('作品が既に鍵を持っていても、投函は作品の PriceRecord を作らない', async () => {
    const platform = await db.platform.findFirstOrThrow({ where: { name: PLATFORM } });
    const content = await db.content.create({
      data: {
        title: '既に鍵を持つ作品',
        contentTypeId: 'manga',
        platformId: platform.id,
        externalId: EXTERNAL_ID
      },
      select: { id: true }
    });

    const res = await post(envelope({ purchase: purchase() }));

    expect(res.status).toBe(201);
    expect(res.body.purchase).toBe('created');
    expect(await db.priceRecord.count({ where: { contentId: content.id } })).toBe(0);
  });

  describe('purchase の 400', () => {
    it('オフセットの無い purchasedAt は 400 で、行も書かれない', async () => {
      const res = await post(
        envelope({ purchase: purchase({ purchasedAt: '2026-01-25T15:06:00' }) })
      );

      expect(res.status).toBe(400);
      expect(await db.collectedMetadata.count()).toBe(0);
    });

    it('負の price は 400', async () => {
      const res = await post(envelope({ purchase: purchase({ price: -1 }) }));
      expect(res.status).toBe(400);
    });

    it('3文字でない currency は 400', async () => {
      const res = await post(envelope({ purchase: purchase({ currency: 'JP' }) }));
      expect(res.status).toBe(400);
    });

    it('purchase の未知キーは 400（strict）', async () => {
      const res = await post(envelope({ purchase: purchase({ note: 'メモ' }) }));
      expect(res.status).toBe(400);
    });

    it('小文字の currency は大文字へ寄って通る', async () => {
      const res = await post(envelope({ purchase: purchase({ currency: 'jpy' }) }));

      expect(res.status).toBe(201);
      expect(res.body.purchase).toBe('created');
      const saved = await row(res.body.id);
      expect(saved.currency).toBe('JPY');
    });
  });
});

describe('POST /api/inbox/collected の検証エラー', () => {
  it('必須欄が欠けていれば 400 で、ボディに issues 配列を返す', async () => {
    const body = envelope();
    delete body.externalId;

    const res = await post(body);

    expect(res.status).toBe(400);
    // 送り主は人ではなく拡張なので、機械可読な issues が無いと直しようがない
    expect(Array.isArray(res.body.issues)).toBe(true);
    expect(res.body.issues.length).toBeGreaterThan(0);
    expect(issuePaths(res.body)).toContain('externalId');
    expect(await db.collectedMetadata.count()).toBe(0);
  });

  it('封筒の未知キーは 400（strict が効いている）', async () => {
    // 黙って捨てると拡張は「送れた」と思ったまま値だけが消える
    const res = await post(envelope({ collectorName: 'ext' }));

    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.issues)).toBe(true);
    expect(await db.collectedMetadata.count()).toBe(0);
  });

  it('payload の未知キーは 400 だが、同じ項目を extra へ入れれば通る', async () => {
    const rejected = await post(envelope({ payload: payload({ circleRank: 'A' }) }));

    expect(rejected.status).toBe(400);
    expect(Array.isArray(rejected.body.issues)).toBe(true);
    expect(await db.collectedMetadata.count()).toBe(0);

    // サイト固有の項目は extra に入れる約束。素通しで保存される
    const accepted = await post(envelope({ payload: payload({ extra: { circleRank: 'A' } }) }));

    expect(accepted.status).toBe(201);
    expect(JSON.parse((await row(accepted.body.id)).payload).extra).toEqual({ circleRank: 'A' });
  });

  it('上限を超えた description は 400（セレクタが外れてページ全文が入った形）', async () => {
    const tooLong = 'あ'.repeat(COLLECTED_LIMITS.description + 1);

    const res = await post(envelope({ payload: payload({ description: tooLong }) }));

    expect(res.status).toBe(400);
    expect(issuePaths(res.body)).toContain('description');
    expect(await db.collectedMetadata.count()).toBe(0);
  });
});

describe('POST /api/inbox/collected - サムネイル', () => {
  /** 最小の有効な PNG（1x1）。マジックバイトが通ることだけが要件 */
  const PNG_BASE64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk' +
    'YPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

  const readSaved = (p: string) => fs.readFileSync(path.join(dataDir, p));

  it('サムネイル付きの投函で実ファイルが保存され、thumbnailPath が入る', async () => {
    const res = await post(envelope({ thumbnail: PNG_BASE64 }));
    expect(res.status).toBe(201);

    const saved = await row(res.body.id);
    expect(saved.thumbnailPath).toMatch(/^\.inbox\/thumbnails\/[0-9a-f]{32}\.png$/);
    expect(readSaved(saved.thumbnailPath!).length).toBeGreaterThan(0);
  });

  it('data URL の頭が付いていても受ける', async () => {
    const res = await post(envelope({ thumbnail: `data:image/png;base64,${PNG_BASE64}` }));
    expect(res.status).toBe(201);
    expect((await row(res.body.id)).thumbnailPath).not.toBeNull();
  });

  it('サムネイルを送らなければ thumbnailPath は null のまま', async () => {
    const res = await post(envelope());
    expect(res.status).toBe(201);
    expect((await row(res.body.id)).thumbnailPath).toBeNull();
  });

  it('再投函でサムネイルだけ後から付けられる', async () => {
    const first = await post(envelope());
    expect((await row(first.body.id)).thumbnailPath).toBeNull();

    const second = await post(envelope({ thumbnail: PNG_BASE64 }));
    expect(second.body.outcome).toBe('updated');
    expect((await row(first.body.id)).thumbnailPath).not.toBeNull();
  });

  it('サムネイル無しで再投函しても、既にあるサムネイルは消えない', async () => {
    const first = await post(envelope({ thumbnail: PNG_BASE64 }));
    const before = (await row(first.body.id)).thumbnailPath;

    await post(envelope({ payload: payload({ title: '改題' }) }));
    expect((await row(first.body.id)).thumbnailPath).toBe(before);
  });

  it('壊れた採録（kept）ではサムネイルを差し替えない', async () => {
    // メタデータは古いままなのに絵だけ新しい、という出所のずれた行を作らない
    const first = await post(envelope({ thumbnail: PNG_BASE64 }));
    const before = (await row(first.body.id)).thumbnailPath;

    const second = await post(
      envelope({
        missing: ['title'],
        thumbnail: PNG_BASE64,
        payload: payload({ title: undefined })
      })
    );
    expect(second.body.outcome).toBe('kept');
    expect((await row(first.body.id)).thumbnailPath).toBe(before);
  });

  it('画像でないバイト列は 400 で、採録行も残らない', async () => {
    // 拡張が名乗る形式を信用せずマジックバイトで判定していることの担保。
    // あわせて「画像の検証は DB へ書く前に済ませる」契約も固定する — 検証が後ろだと
    // 400 を返しながら行だけ残る
    const notImage = Buffer.from('this is definitely not an image').toString('base64');
    const res = await post(envelope({ thumbnail: notImage }));
    expect(res.status).toBe(400);
    expect(await db.collectedMetadata.count()).toBe(0);
  });

  it('壊れた画像付きの再投函は、既存行を1文字も書き換えない', async () => {
    // 一番痛い壊れ方。ここが緩むと payload だけ新しく絵は古いままの行ができる
    const first = await post(envelope({ thumbnail: PNG_BASE64 }));
    const before = await row(first.body.id);

    const notImage = Buffer.from('broken').toString('base64');
    const res = await post(
      envelope({ thumbnail: notImage, payload: payload({ title: '新しい題' }), moduleVersion: 99 })
    );
    expect(res.status).toBe(400);

    const after = await row(first.body.id);
    expect(after.payload).toBe(before.payload);
    expect(after.moduleVersion).toBe(before.moduleVersion);
    expect(after.thumbnailPath).toBe(before.thumbnailPath);
  });

  it('スキーマ段の長さ上限を超えたサムネイルは 400', async () => {
    const tooLong = 'A'.repeat(COLLECTED_LIMITS.thumbnailBase64 + 4);
    const res = await post(envelope({ thumbnail: tooLong }));
    expect(res.status).toBe(400);
    expect(issuePaths(res.body)).toContain('thumbnail');
  });
});

/**
 * 読み出し（`GET /inbox/collected`）の結合テスト。
 *
 * role を出し分ける必要があるので、admin の `app` とは別に role=user のアプリを組む
 * （`stubAuth` は生成時に role を固定するため、1つのアプリでは切り替えられない）。
 *
 * **writeGuard は挟まない。** 本番では POST が writeGuard でも塞がれる（二重）が、
 * ここで見たいのは**このルータ自身が admin を強制していること**。writeGuard を挟むと
 * 403 がどちらの層から出たのか区別できず、ルータのガードを外しても緑のままになる。
 */
const userApp = express();
userApp.use(express.json({ limit: '2mb' }));
userApp.use(stubAuth({ role: 'user' }));
userApp.use('/api', createInboxRouter(db, dataDir));
userApp.use(errorHandler);

/** 最小の有効な PNG（1x1）。hasThumbnail を立てるためだけに使う */
const THUMB_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk' +
  'YPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const list = (query = '') => request(app).get(`/api/inbox/collected${query}`);
const detail = (id: number | string) => request(app).get(`/api/inbox/collected/${id}`);

/** 一覧が返す DTO のうち、テストで見る欄だけ */
type Item = {
  id: number;
  externalId: string;
  platform: string;
  hasThumbnail: boolean;
  missing: string[];
};

/**
 * 受信時刻を直接動かす。`receivedAt` は `@default(now())` 任せで連続投函だとほぼ同着に
 * なるため、並び順を検証するには行を直接書き換えて差を作るしかない
 */
const setReceivedAt = (id: number, iso: string) =>
  db.collectedMetadata.update({ where: { id }, data: { receivedAt: new Date(iso) } });

describe('GET /api/inbox/collected', () => {
  it('投函した採録が一覧に出る（payload はオブジェクト・platform は名前・thumbnailPath は返さない）', async () => {
    const created = await post(envelope({ payload: payload({ tagNames: ['連載'] }) }));
    expect(created.status).toBe(201);

    const res = await list();

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    const item = res.body.items[0];
    expect(item.id).toBe(created.body.id);
    expect(item.externalId).toBe(EXTERNAL_ID);
    // 文字列のまま返すと、読む側全員が二重パースを覚えることになる（保存形式は内部都合）
    expect(typeof item.payload).toBe('object');
    expect(item.payload).toMatchObject({ title: '採録した作品', tagNames: ['連載'] });
    expect(item.missing).toEqual([]);
    // 拡張は自分が送った名前しか持っていないので、id だけでは突き合わせられない
    expect(item.platform).toBe(PLATFORM);
    expect(typeof item.platformId).toBe('number');
    // 配信経路がまだ無い以上、辿れないパスを返すのは嘘になる
    expect(item).not.toHaveProperty('thumbnailPath');
    expect(item.hasThumbnail).toBe(false);
  });

  it('記事本文は一覧に載せず、文字数だけ articleBodyLength で返す（本文が無ければ null）', async () => {
    const body = '# 見出し\n\n本文です';
    await post(envelope({ externalId: 'WITH-BODY', payload: payload({ articleBody: body }) }));
    await post(envelope({ externalId: 'NO-BODY' }));

    const res = await list();

    const byExternalId = new Map<string, Item>(
      (res.body.items as Item[]).map((i) => [i.externalId, i])
    );
    const withBody = res.body.items.find((i: Item) => i.externalId === 'WITH-BODY') as Record<
      string,
      unknown
    >;
    expect(withBody.articleBodyLength).toBe(body.length);
    expect(withBody.payload).not.toHaveProperty('articleBody');
    expect(JSON.stringify(res.body)).not.toContain('本文です');
    expect(byExternalId.has('NO-BODY')).toBe(true);
    const noBody = res.body.items.find((i: Item) => i.externalId === 'NO-BODY');
    expect(noBody.articleBodyLength).toBeNull();
  });

  it('ageRating / workFormat 付きの投函は GET でも payload に出る', async () => {
    const created = await post(
      envelope({ payload: payload({ ageRating: '全年齢', workFormat: 'ボイス・ASMR' }) })
    );
    expect(created.status).toBe(201);

    const res = await list();

    const item = res.body.items[0];
    expect(item.payload.ageRating).toBe('全年齢');
    expect(item.payload.workFormat).toBe('ボイス・ASMR');
  });

  it('hasThumbnail はサムネイルの有無で切り替わり、パスは漏れない', async () => {
    await post(envelope({ externalId: 'NO-THUMB' }));
    await post(envelope({ externalId: 'WITH-THUMB', thumbnail: THUMB_PNG }));

    const res = await list();

    const byExternalId = new Map<string, Item>(
      (res.body.items as Item[]).map((i) => [i.externalId, i])
    );
    expect(byExternalId.get('WITH-THUMB')?.hasThumbnail).toBe(true);
    expect(byExternalId.get('NO-THUMB')?.hasThumbnail).toBe(false);
    for (const item of res.body.items) expect(item).not.toHaveProperty('thumbnailPath');
  });

  it('新しく届いた順（receivedAt 降順）に並ぶ', async () => {
    // 「さっき投函したものが一番上に来る」ことが開発中いちばん役に立つ
    const a = await post(envelope({ externalId: 'A' }));
    const b = await post(envelope({ externalId: 'B' }));
    const c = await post(envelope({ externalId: 'C' }));
    await setReceivedAt(a.body.id, '2026-08-01T00:00:00.000Z');
    await setReceivedAt(b.body.id, '2026-08-03T00:00:00.000Z');
    await setReceivedAt(c.body.id, '2026-08-02T00:00:00.000Z');

    const res = await list();

    expect((res.body.items as Item[]).map((i) => i.externalId)).toEqual(['B', 'C', 'A']);
  });

  it('receivedAt が同値なら id の降順で決着する（並びが実行ごとに揺れない）', async () => {
    const a = await post(envelope({ externalId: 'A' }));
    const b = await post(envelope({ externalId: 'B' }));
    const same = '2026-08-01T00:00:00.000Z';
    await setReceivedAt(a.body.id, same);
    await setReceivedAt(b.body.id, same);

    const res = await list();

    expect((res.body.items as Item[]).map((i) => i.id)).toEqual([b.body.id, a.body.id]);
  });

  it('page / pageSize で分割でき、同じ行が2ページに跨らない', async () => {
    const ids: number[] = [];
    for (const [i, ext] of ['A', 'B', 'C'].entries()) {
      const created = await post(envelope({ externalId: ext }));
      await setReceivedAt(created.body.id, `2026-08-0${i + 1}T00:00:00.000Z`);
      ids.push(created.body.id);
    }

    const first = await list('?page=1&pageSize=2');
    const second = await list('?page=2&pageSize=2');

    expect(first.body.items).toHaveLength(2);
    expect(second.body.items).toHaveLength(1);
    // total はページの件数ではなく総数
    expect(first.body.total).toBe(3);
    expect(second.body.total).toBe(3);
    const seen = [...(first.body.items as Item[]), ...(second.body.items as Item[])].map(
      (i) => i.id
    );
    expect(new Set(seen).size).toBe(3);
  });

  it('pageSize は既定値を持ち、上限を超える指定は丸める（400 にはしない）', async () => {
    await post(envelope());

    const def = await list();
    expect(def.body.pageSize).toBe(COLLECTED_LIST_LIMITS.defaultPageSize);
    expect(def.body.page).toBe(1);

    // payload を丸ごと載せて返すので、一撃で全件を引かせない
    const huge = await list('?pageSize=100000');
    expect(huge.status).toBe(200);
    expect(huge.body.pageSize).toBe(COLLECTED_LIST_LIMITS.maxPageSize);
  });

  it('?platform= で絞れて、total も絞り込み後の件数になる', async () => {
    const OTHER = 'べつのサイト'.normalize('NFC');
    await db.platform.create({ data: { name: OTHER } });
    await post(envelope({ externalId: 'MINE' }));
    await post(envelope({ platform: OTHER, externalId: 'THEIRS' }));

    const res = await list(`?platform=${encodeURIComponent(OTHER)}`);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect((res.body.items as Item[]).map((i) => i.externalId)).toEqual(['THEIRS']);
    expect(res.body.items[0].platform).toBe(OTHER);
  });

  it('未登録の platform 名でも 400 にせず空配列を返す', async () => {
    // 絞り込みは検索であって投函ではない。名前が無いのは「該当する採録が無い」だけ
    await post(envelope());

    const res = await list(`?platform=${encodeURIComponent('知らないサイト')}`);

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
    expect(res.body.total).toBe(0);
  });

  it('?broken=true で必須項目が欠けた採録だけ返る（サイト改装の検知口）', async () => {
    await post(envelope({ externalId: 'OK' }));
    // 既存行が無ければ壊れた採録も記録される（壊れていることを可視化するため）
    const broken = await post(
      envelope({ externalId: 'NG', missing: ['title'], payload: payload({ title: undefined }) })
    );
    expect(broken.status).toBe(201);

    const res = await list('?broken=true');

    expect(res.body.total).toBe(1);
    expect((res.body.items as Item[]).map((i) => i.externalId)).toEqual(['NG']);
    expect(res.body.items[0].missing).toEqual(['title']);
    // 既定では壊れた採録も混ざったまま返る（絞り込みは明示した時だけ）
    expect((await list()).body.total).toBe(2);
  });
});

/**
 * 一覧の検索（`?q=`）・並び順（`?sort=`）・4択バッジの内訳（`counts`）。
 *
 * `title` 列は payload.title の写し（saveCollected が shortTextField で NFC 化してから書く）。
 * `?q=` はこの列と externalId だけを見る —— payload 全体（JSON 文字列）に当てると
 * 説明文やタグにまで当たって結果を説明できなくなるため。
 */
describe('GET /api/inbox/collected — 検索・並び順・件数', () => {
  it('?q= は title の部分一致で絞り込める', async () => {
    const KEYWORD = '桜の魔法少女';
    await post(envelope({ externalId: 'BY-TITLE', payload: payload({ title: `${KEYWORD}外伝` }) }));
    await post(envelope({ externalId: 'OTHER', payload: payload({ title: '別の作品' }) }));

    const res = await list(`?q=${encodeURIComponent(KEYWORD)}`);

    expect(res.status).toBe(200);
    expect((res.body.items as Item[]).map((i) => i.externalId)).toEqual(['BY-TITLE']);
  });

  it('?q= は externalId の部分一致にも当たるが、説明文には当たらない', async () => {
    const KEYWORD = '桜の魔法少女';
    await post(
      envelope({ externalId: `EXT-${KEYWORD}-002`, payload: payload({ title: '別の作品名' }) })
    );
    await post(
      envelope({
        externalId: 'NO-MATCH',
        payload: payload({ title: '無関係な作品', description: `${KEYWORD}についての説明文` })
      })
    );

    const res = await list(`?q=${encodeURIComponent(KEYWORD)}`);

    expect(res.status).toBe(200);
    expect((res.body.items as Item[]).map((i) => i.externalId)).toEqual([`EXT-${KEYWORD}-002`]);
  });

  it('NFD で送った ?q= でも NFC の title に当たる', async () => {
    // ソースへ直書きすると編集経路で NFC 化され得るため、正規化前後で明示的に構築する
    const nfc = 'バラード'.normalize('NFC');
    const nfd = 'バラード'.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    await post(envelope({ externalId: 'NFD-MATCH', payload: payload({ title: `${nfc}集` }) }));

    const res = await list(`?q=${encodeURIComponent(nfd)}`);

    expect(res.status).toBe(200);
    expect((res.body.items as Item[]).map((i) => i.externalId)).toEqual(['NFD-MATCH']);
  });

  it('?sort=collected_desc / collected_asc で届いた順を反転でき、既定は collected_desc と同じ', async () => {
    const a = await post(envelope({ externalId: 'A' }));
    const b = await post(envelope({ externalId: 'B' }));
    const c = await post(envelope({ externalId: 'C' }));
    await setReceivedAt(a.body.id, '2026-08-01T00:00:00.000Z');
    await setReceivedAt(b.body.id, '2026-08-03T00:00:00.000Z');
    await setReceivedAt(c.body.id, '2026-08-02T00:00:00.000Z');

    const byDefault = await list();
    const desc = await list('?sort=collected_desc');
    const asc = await list('?sort=collected_asc');

    expect((byDefault.body.items as Item[]).map((i) => i.externalId)).toEqual(['B', 'C', 'A']);
    expect((desc.body.items as Item[]).map((i) => i.externalId)).toEqual(['B', 'C', 'A']);
    expect((asc.body.items as Item[]).map((i) => i.externalId)).toEqual(['A', 'C', 'B']);
  });

  it('?sort=title_asc は題名の辞書順に並び、title が無い（壊れた）採録は末尾になる', async () => {
    await post(envelope({ externalId: 'A', payload: payload({ title: 'いろは' }) }));
    await post(envelope({ externalId: 'B', payload: payload({ title: 'あいう' }) }));
    const broken = await post(
      envelope({ externalId: 'BROKEN', missing: ['title'], payload: payload({ title: undefined }) })
    );
    expect(broken.status).toBe(201);

    const res = await list('?sort=title_asc');

    expect((res.body.items as Item[]).map((i) => i.externalId)).toEqual(['B', 'A', 'BROKEN']);
  });

  it('?sort= に不正な値を渡すと 400', async () => {
    await post(envelope());

    const res = await list('?sort=unknown');

    expect(res.status).toBe(400);
  });

  it('counts は linked / broken の絞り込みを無視して母集団で数える', async () => {
    const platform = await db.platform.findFirstOrThrow({ where: { name: PLATFORM } });
    await post(envelope({ externalId: 'UNLINKED' }));
    await post(
      envelope({ externalId: 'BROKEN', missing: ['title'], payload: payload({ title: undefined }) })
    );
    await post(envelope({ externalId: 'LINKED' }));
    await db.content.create({
      data: {
        title: '紐付け先',
        contentTypeId: 'manga',
        platformId: platform.id,
        externalId: 'LINKED'
      }
    });

    const all = await list();
    const onlyLinked = await list('?linked=true');
    const onlyBroken = await list('?broken=true');

    const expected = { all: 3, unlinked: 2, linked: 1, broken: 1 };
    expect(all.body.counts).toEqual(expected);
    // 絞り込み（linked/broken）を変えても counts は動かない
    expect(onlyLinked.body.counts).toEqual(expected);
    expect(onlyBroken.body.counts).toEqual(expected);
    // 絞り込み自体はちゃんと効いている（counts が動かないだけ）
    expect((onlyLinked.body.items as Item[]).map((i) => i.externalId)).toEqual(['LINKED']);
    expect((onlyBroken.body.items as Item[]).map((i) => i.externalId)).toEqual(['BROKEN']);
  });

  it('counts は platform と q を当てた母集団で数える', async () => {
    const OTHER = 'べつのサイト（採録検索テスト）'.normalize('NFC');
    await db.platform.create({ data: { name: OTHER } });
    const KEYWORD = '桜の魔法少女';
    await post(envelope({ externalId: 'MINE-MATCH', payload: payload({ title: KEYWORD }) }));
    await post(envelope({ externalId: 'MINE-OTHER', payload: payload({ title: '別の作品' }) }));
    await post(
      envelope({
        platform: OTHER,
        externalId: 'THEIRS-MATCH',
        payload: payload({ title: `${KEYWORD}2` })
      })
    );

    const res = await list(
      `?platform=${encodeURIComponent(PLATFORM)}&q=${encodeURIComponent(KEYWORD)}`
    );

    expect(res.body.counts).toEqual({ all: 1, unlinked: 1, linked: 0, broken: 0 });
    expect((res.body.items as Item[]).map((i) => i.externalId)).toEqual(['MINE-MATCH']);
  });
});

/**
 * 採録と買った事実は同じ行（collected_metadata）に同居するが、money:read の枠は
 * `/inbox/purchases` と `/inbox/collected/:id/resolved` だけ。一覧・単品（inbox:read）の
 * select（COLLECTED_SELECT）に金額列が混ざっていないことを機械強制する
 * （inboxResolved.test.ts の「応答に金額を含まない」テストと同じ形）。
 */
describe('GET /api/inbox/collected — 金額を返さない', () => {
  it('購入付きで投函しても、一覧・単品の応答に金額・購入固有のキーが現れない', async () => {
    const created = await post(envelope({ purchase: purchase() }));
    expect(created.status).toBe(201);

    const listRes = await list();
    const detailRes = await detail(created.body.id);

    for (const body of [listRes.body, detailRes.body]) {
      expect(JSON.stringify(body)).not.toContain(String(PURCHASE_AMOUNT));
    }
    const item = listRes.body.items[0];
    for (const key of ['purchasedAt', 'price', 'currency', 'purchase', 'priceRecordId']) {
      expect(item).not.toHaveProperty(key);
      expect(detailRes.body).not.toHaveProperty(key);
    }
  });
});

describe('GET /api/inbox/collected — purchased（購入の有無）', () => {
  it('購入付きで投函すると一覧・単品とも purchased: true', async () => {
    const created = await post(envelope({ purchase: purchase() }));
    expect(created.status).toBe(201);

    const listRes = await list();
    const detailRes = await detail(created.body.id);

    expect(listRes.body.items[0].purchased).toBe(true);
    expect(detailRes.body.purchased).toBe(true);
  });

  it('購入が無ければ purchased: false', async () => {
    const created = await post(envelope());
    expect(created.status).toBe(201);

    const listRes = await list();
    const detailRes = await detail(created.body.id);

    expect(listRes.body.items[0].purchased).toBe(false);
    expect(detailRes.body.purchased).toBe(false);
  });
});

describe('GET /api/inbox/collected — fileSetGroups（作品ファイルの要約）', () => {
  // ここでは要約の畳み方だけを見るので、束の行は declareFileSet を通さず直接作る
  // （宣言→TUS 転送→完了の一連は declareFileSet.test.ts / acceptCollectedFile.test.ts が網羅する）
  const manifestOf = (bytes: number, sha256Char: string) =>
    JSON.stringify([{ bytes, sha256: sha256Char.repeat(64) }]);

  it('束が無い採録は一覧・単品とも fileSetGroups が空', async () => {
    const created = await post(envelope());

    const listRes = await list();
    const detailRes = await detail(created.body.id);

    expect(listRes.body.items[0].fileSetGroups).toEqual([]);
    expect(detailRes.body.fileSetGroups).toEqual([]);
  });

  it('受信途中の束は pending に出る（complete は null）', async () => {
    const created = await post(envelope());
    // 「放置」判定（24時間）に掛からないよう、作成直後の時刻にする
    const createdAt = new Date();
    const set = await db.collectedFileSet.create({
      data: {
        collectedId: created.body.id,
        state: 'pending',
        kind: 'images',
        manifest: manifestOf(100, 'a'),
        fileCount: 1,
        totalBytes: 100n,
        collectedAt: new Date('2026-09-19T00:00:00.000Z'),
        createdAt
      }
    });

    const listRes = await list();
    const detailRes = await detail(created.body.id);

    const expected = {
      complete: null,
      pending: {
        setId: set.id,
        kind: 'images',
        fileCount: 1,
        totalBytes: 100,
        createdAt: createdAt.toISOString(),
        active: false,
        stale: false
      }
    };
    expect(listRes.body.items[0].fileSetGroups).toEqual([{ kind: 'images', ...expected }]);
    expect(detailRes.body.fileSetGroups).toEqual([{ kind: 'images', ...expected }]);
  });

  it('通信中（markUploadStart で記録）の束は pending.active が true で、24時間超でも stale は false', async () => {
    const created = await post(envelope());
    const staleCreatedAt = new Date(Date.now() - INBOX_FILE_STALE_MS - 1000);
    const set = await db.collectedFileSet.create({
      data: {
        collectedId: created.body.id,
        state: 'pending',
        kind: 'images',
        manifest: manifestOf(100, 'a'),
        fileCount: 1,
        totalBytes: 100n,
        collectedAt: new Date('2026-09-19T00:00:00.000Z'),
        createdAt: staleCreatedAt
      }
    });
    markUploadStart(set.id, 'up-active', 0);

    const listRes = await list();
    const detailRes = await detail(created.body.id);

    for (const body of [listRes.body.items[0], detailRes.body]) {
      expect(body.fileSetGroups[0].pending.active).toBe(true);
      expect(body.fileSetGroups[0].pending.stale).toBe(false);
    }
  });

  it('通信していない受信途中の束は、作成から24時間以上経つと stale が true', async () => {
    const created = await post(envelope());
    const staleCreatedAt = new Date(Date.now() - INBOX_FILE_STALE_MS - 1000);
    await db.collectedFileSet.create({
      data: {
        collectedId: created.body.id,
        state: 'pending',
        kind: 'images',
        manifest: manifestOf(100, 'a'),
        fileCount: 1,
        totalBytes: 100n,
        collectedAt: new Date('2026-09-19T00:00:00.000Z'),
        createdAt: staleCreatedAt
      }
    });

    const listRes = await list();
    const detailRes = await detail(created.body.id);

    for (const body of [listRes.body.items[0], detailRes.body]) {
      expect(body.fileSetGroups[0].pending.active).toBe(false);
      expect(body.fileSetGroups[0].pending.stale).toBe(true);
    }
  });

  it('完了済みの束は complete に出る（imported は null）', async () => {
    const created = await post(envelope());
    const completedAt = new Date('2026-09-21T00:00:00.000Z');
    const set = await db.collectedFileSet.create({
      data: {
        collectedId: created.body.id,
        state: 'complete',
        kind: 'text',
        manifest: manifestOf(200, 'b'),
        fileCount: 1,
        totalBytes: 200n,
        collectedAt: new Date('2026-09-19T00:00:00.000Z'),
        completedAt
      }
    });

    const listRes = await list();
    const detailRes = await detail(created.body.id);

    const expected = {
      complete: {
        setId: set.id,
        kind: 'text',
        fileCount: 1,
        totalBytes: 200,
        completedAt: completedAt.toISOString(),
        imported: null
      },
      pending: null
    };
    expect(listRes.body.items[0].fileSetGroups).toEqual([{ kind: 'text', ...expected }]);
    expect(detailRes.body.fileSetGroups).toEqual([{ kind: 'text', ...expected }]);
  });

  it('取り込み済みの束は complete.imported に作品 id と時刻が出る（行は残る）', async () => {
    const created = await post(envelope());
    const content = await db.content.create({
      data: { title: '取り込み先の作品', contentTypeId: 'manga' },
      select: { id: true }
    });
    const completedAt = new Date('2026-09-21T00:00:00.000Z');
    const importedAt = new Date('2026-09-22T00:00:00.000Z');
    const set = await db.collectedFileSet.create({
      data: {
        collectedId: created.body.id,
        state: 'complete',
        kind: 'images',
        manifest: manifestOf(300, 'c'),
        fileCount: 1,
        totalBytes: 300n,
        collectedAt: new Date('2026-09-19T00:00:00.000Z'),
        completedAt,
        importedAt,
        importedContentId: content.id
      }
    });

    const listRes = await list();
    const detailRes = await detail(created.body.id);

    const expected = {
      complete: {
        setId: set.id,
        kind: 'images',
        fileCount: 1,
        totalBytes: 300,
        completedAt: completedAt.toISOString(),
        imported: { contentId: content.id, at: importedAt.toISOString() }
      },
      pending: null
    };
    expect(listRes.body.items[0].fileSetGroups).toEqual([{ kind: 'images', ...expected }]);
    expect(detailRes.body.fileSetGroups).toEqual([{ kind: 'images', ...expected }]);
  });

  it('要約に manifest など余計な列が出ない（金額と同じ境界）', async () => {
    const created = await post(envelope());
    await db.collectedFileSet.create({
      data: {
        collectedId: created.body.id,
        state: 'complete',
        kind: 'images',
        manifest: manifestOf(100, 'd'),
        fileCount: 1,
        totalBytes: 100n,
        collectedAt: new Date('2026-09-19T00:00:00.000Z'),
        completedAt: new Date('2026-09-21T00:00:00.000Z')
      }
    });

    const res = await detail(created.body.id);

    for (const key of ['manifest', 'collectedId', 'collectedAt']) {
      expect(res.body.fileSetGroups[0].complete).not.toHaveProperty(key);
    }
  });
});

describe('GET /api/inbox/collected — fileSetGroups（kind ごとの束の群）', () => {
  const createSet = (
    collectedId: number,
    kind: string,
    state: 'complete' | 'pending',
    bytes: number
  ) =>
    db.collectedFileSet.create({
      data: {
        collectedId,
        state,
        kind,
        manifest: JSON.stringify([{ bytes, sha256: 'a'.repeat(64) }]),
        fileCount: 1,
        totalBytes: BigInt(bytes),
        collectedAt: new Date('2026-09-19T00:00:00.000Z'),
        createdAt: new Date(),
        completedAt: state === 'complete' ? new Date('2026-09-21T00:00:00.000Z') : undefined
      }
    });

  it('束が無い採録は一覧・単品とも fileSetGroups が空配列', async () => {
    const created = await post(envelope());

    const listRes = await list();
    const detailRes = await detail(created.body.id);

    expect(listRes.body.items[0].fileSetGroups).toEqual([]);
    expect(detailRes.body.fileSetGroups).toEqual([]);
  });

  it('束のある kind だけを images, text, video, audio, other の順で並べ、complete / pending を kind ごとに持つ', async () => {
    const created = await post(envelope());
    const id = created.body.id as number;
    // 作成順をわざと表示の順と変える
    const other = await createSet(id, 'other', 'complete', 10);
    const audio = await createSet(id, 'audio', 'complete', 20);
    const audioPending = await createSet(id, 'audio', 'pending', 25);
    const images = await createSet(id, 'images', 'complete', 30);
    const video = await createSet(id, 'video', 'pending', 40);

    const listRes = await list();
    const detailRes = await detail(id);

    for (const groups of [listRes.body.items[0].fileSetGroups, detailRes.body.fileSetGroups]) {
      expect(groups.map((g: { kind: string }) => g.kind)).toEqual([
        'images',
        'video',
        'audio',
        'other'
      ]);
      const byKind = Object.fromEntries(groups.map((g: { kind: string }) => [g.kind, g]));
      expect(byKind.images.complete.setId).toBe(images.id);
      expect(byKind.images.pending).toBeNull();
      expect(byKind.video.complete).toBeNull();
      expect(byKind.video.pending.setId).toBe(video.id);
      expect(byKind.audio.complete.setId).toBe(audio.id);
      expect(byKind.audio.pending.setId).toBe(audioPending.id);
      expect(byKind.other.complete.setId).toBe(other.id);
      expect(byKind.other.complete.totalBytes).toBe(10);
    }
  });

  it('古いキー fileSets（代表の 1 群）は一覧・単品の応答に無い', async () => {
    const created = await post(envelope());
    const id = created.body.id as number;
    await createSet(id, 'audio', 'complete', 20);
    await createSet(id, 'images', 'complete', 30);

    const listRes = await list();
    const detailRes = await detail(id);

    expect(listRes.body.items[0]).not.toHaveProperty('fileSets');
    expect(detailRes.body).not.toHaveProperty('fileSets');
    expect(listRes.body.items[0].fileSetGroups).toHaveLength(2);
    expect(detailRes.body.fileSetGroups).toHaveLength(2);
  });
});

describe('GET /api/inbox/collected/:id', () => {
  it('単品を一覧と同じ形で返す', async () => {
    const created = await post(envelope({ thumbnail: THUMB_PNG }));

    const res = await detail(created.body.id);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(created.body.id);
    expect(res.body.payload).toMatchObject({ title: '採録した作品' });
    expect(res.body.platform).toBe(PLATFORM);
    expect(res.body.hasThumbnail).toBe(true);
    expect(res.body).not.toHaveProperty('thumbnailPath');
  });

  it('単品にも記事本文は載らず、articleBodyLength だけ返る', async () => {
    const created = await post(envelope({ payload: payload({ articleBody: '本文です' }) }));

    const res = await detail(created.body.id);

    expect(res.body.articleBodyLength).toBe(4);
    expect(res.body.payload).not.toHaveProperty('articleBody');
    expect(JSON.stringify(res.body)).not.toContain('本文です');
  });

  it('存在しない id は 404', async () => {
    const res = await detail(999999);
    expect(res.status).toBe(404);
  });

  it('数値でない id も 404（Prisma へ渡して 500 にしない）', async () => {
    const res = await detail('abc');
    expect(res.status).toBe(404);
  });
});

describe('採録の読み出しの認可', () => {
  it('role=user は一覧を読めない（403）', async () => {
    await post(envelope());

    const res = await request(userApp).get('/api/inbox/collected');

    expect(res.status).toBe(403);
  });

  it('role=user は単品も読めない（403。存在する行でも 404 に化けない）', async () => {
    const created = await post(envelope());

    const res = await request(userApp).get(`/api/inbox/collected/${created.body.id}`);

    expect(res.status).toBe(403);
  });

  it('role=user は投函（POST）もできない（403。行も残らない）', async () => {
    // 採録は投函・閲覧・実体化のすべてが admin の作業なので、ルータ全体を admin に寄せている。
    // 本番では writeGuard でも塞がれるが、ここではルータ自身が塞いでいることを見る
    const res = await request(userApp).post('/api/inbox/collected').send(envelope());

    expect(res.status).toBe(403);
    expect(await db.collectedMetadata.count()).toBe(0);
  });

  it('admin なら投函も読み出しも通る（403 が role によることの対照）', async () => {
    const created = await post(envelope());
    expect(created.status).toBe(201);

    const listed = await list();
    expect(listed.status).toBe(200);
    expect(listed.body.total).toBe(1);

    const single = await detail(created.body.id);
    expect(single.status).toBe(200);
  });
});
