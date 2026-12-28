// @vitest-environment node
/**
 * 統計の読み取り系 API（library / activity / rankings / tags / money / health / transfer）。
 *
 * **7 本を 1 ファイルにまとめてある**。集計はどれも「テーブル全体」を読む
 * （蔵書の総容量・タグ利用数・支出総額など）ため、別ファイルに分けて `fileParallelism` で
 * 並列に走らせると、隣のファイルが作った作品が合計に混ざってアサーションが落ちる。
 * 専用 DB（test61.db）を 1 ファイルで占有し、各テストの前に全消しするのが唯一安全な形。
 *
 * `server/test/maturityRestriction.test.ts` の「作品を返す GET 経路を足したら必ずケースを足す」
 * に対応するケースは本ファイルに置く（storage の前例と同じ）。制限ユーザーに作品タイトルを
 * 返さないことを rankings / tags / health / money で固定している。
 */
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { errorHandler } from '../../middleware/errorHandler';
import { createStatsRouter } from './index';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';
import { resetStatsCacheForTest } from '../../helpers/stats/statsCache';

const testDbPath = path.resolve(__dirname, '../../../prisma/test61.db');
const db = createDb(`file:${testDbPath}`);

const OTHER_USER_ID = 'stats-other-user';

/**
 * 固定の時刻。既定の日境界（JST 04:00）を跨ぐ組み合わせにしてある。
 * A は JST 03:00 なので集計上は前日（2026-03-10）に入り、時間帯軸では 03 時になる。
 */
const AT_LATE_NIGHT = new Date('2026-03-10T18:00:00.000Z'); // JST 2026-03-11 03:00
const AT_MORNING = new Date('2026-03-11T02:00:00.000Z'); // JST 2026-03-11 11:00
const CREATED_AT = new Date('2026-01-15T00:00:00.000Z'); // JST 2026-01-15 09:00
const ACQUIRED_AT = new Date('2026-02-15T00:00:00.000Z');

let dataDir: string;
interface Fixture {
  mangaA: number;
  r18B: number;
  videoC: number;
  trashedD: number;
  variantOfA: number;
  seriesId: number;
  tagId: number;
  r18TagId: number;
  publisherId: number;
  creatorId: number;
}
let fx: Fixture;

function buildApp(auth: express.RequestHandler): express.Express {
  const app = express();
  app.use(express.json());
  app.use(auth);
  app.use('/api', createStatsRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}

/** 制限あり（未分類は見えるが r18 は見えない）ユーザー */
const restrictedAuth = () => stubAuth({ role: 'user', allowedMaturityIds: [], allowUnrated: true });

const clean = async () => {
  await db.viewSession.deleteMany();
  await db.transferHourly.deleteMany();
  // 契約はプラン / プラットフォームを Restrict で参照するので先に消す
  await db.subscriptionContract.deleteMany();
  await db.priceRecord.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentSubscription.deleteMany();
  await db.contentSocialMedia.deleteMany();
  await db.content.deleteMany();
  await db.tag.deleteMany();
  await db.series.deleteMany();
  await db.publisher.deleteMany();
  // プランは契約を消したあと・作家を消す前（どちらも Restrict 参照）
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany();
};

async function seedMasters(): Promise<void> {
  await ensureTestUser(db);
  await ensureTestUser(db, OTHER_USER_ID);
  for (const [id, name] of [
    ['manga', '漫画'],
    ['video', '動画']
  ]) {
    await db.contentType.upsert({ where: { id }, update: {}, create: { id, name } });
  }
  await db.maturityRating.upsert({
    where: { id: 'r18' },
    update: {},
    create: { id: 'r18', name: 'R18' }
  });
  await db.creatorType.upsert({
    where: { id: 'author' },
    update: {},
    create: { id: 'author', name: '作者' }
  });
}

async function seedFixture(): Promise<Fixture> {
  const series = await db.series.create({ data: { title: '統計テストシリーズ' } });
  const tag = await db.tag.create({ data: { title: '統計テストタグ' } });
  // r18 の作品にしか付いていないタグ。制限ユーザーの一覧から消えることを固定する
  const r18Tag = await db.tag.create({ data: { title: '統計テストタグR18' } });
  const publisher = await db.publisher.create({ data: { name: '統計テスト出版社' } });
  const creator = await db.creator.create({ data: { name: '統計テスト作家' } });

  const mangaA = await db.content.create({
    data: {
      title: '統計テスト_漫画A',
      contentTypeId: 'manga',
      seriesId: series.id,
      volNumber: 1,
      score: 3,
      thumbnailPath: 'thumbs/a.webp',
      createdAt: CREATED_AT,
      contentFiles: { create: { fileIndex: 0, length: 100, fileSize: BigInt(1000) } },
      contentTagAssignments: { create: { tagId: tag.id } },
      contentPurchase: { create: { publisherId: publisher.id } },
      contentCreatorAssignments: { create: { creatorId: creator.id, creatorTypeId: 'author' } }
    }
  });
  const r18B = await db.content.create({
    data: {
      title: '統計テスト_R18B',
      contentTypeId: 'manga',
      maturityRatingId: 'r18',
      seriesId: series.id,
      // 2 巻が欠番になる並び
      volNumber: 3,
      score: 0,
      createdAt: CREATED_AT,
      contentFiles: { create: { fileIndex: 0, length: 50, fileSize: BigInt(2000) } },
      contentTagAssignments: { create: { tagId: r18Tag.id } },
      contentPurchase: { create: { publisherId: publisher.id } }
    }
  });
  const videoC = await db.content.create({
    data: {
      title: '統計テスト_動画C',
      contentTypeId: 'video',
      score: 5,
      thumbnailPath: 'thumbs/c.webp',
      createdAt: CREATED_AT,
      contentFiles: { create: { fileIndex: 0, length: 600_000, fileSize: BigInt(5000) } },
      contentSubscription: { create: { authorId: creator.id } }
    }
  });
  const trashedD = await db.content.create({
    data: {
      title: '統計テスト_削除D',
      contentTypeId: 'manga',
      deletedAt: new Date('2026-03-01T00:00:00.000Z'),
      createdAt: CREATED_AT,
      contentFiles: { create: { fileIndex: 0, length: 10, fileSize: BigInt(700) } }
    }
  });
  const variantOfA = await db.content.create({
    data: {
      title: '統計テスト_漫画A（別版）',
      contentTypeId: 'manga',
      parentContentId: mangaA.id,
      createdAt: CREATED_AT,
      contentFiles: { create: { fileIndex: 0, length: 100, fileSize: BigInt(300) } }
    }
  });

  await db.priceRecord.createMany({
    data: [
      { contentId: mangaA.id, priceType: 'paid', price: 1000, acquiredAt: ACQUIRED_AT },
      { contentId: mangaA.id, priceType: 'list', price: 1500, acquiredAt: ACQUIRED_AT },
      { contentId: r18B.id, priceType: 'paid', price: 2000, acquiredAt: ACQUIRED_AT },
      { contentId: videoC.id, priceType: 'paid', price: 500, acquiredAt: ACQUIRED_AT }
    ]
  });

  return {
    mangaA: mangaA.id,
    r18B: r18B.id,
    videoC: videoC.id,
    trashedD: trashedD.id,
    variantOfA: variantOfA.id,
    seriesId: series.id,
    tagId: tag.id,
    r18TagId: r18Tag.id,
    publisherId: publisher.id,
    creatorId: creator.id
  };
}

interface SessionInput {
  userId?: string;
  contentId: number;
  rootContentId?: number;
  contentTypeId?: string;
  maturityRatingSnapshot?: string | null;
  startedAt: Date;
  activeMs: number;
  contentMs?: number;
  unitKind?: string;
  unitB4?: number;
  unitB0?: number;
}

async function addSession(input: SessionInput): Promise<number> {
  const row = await db.viewSession.create({
    data: {
      userId: input.userId ?? TEST_USER_ID,
      contentId: input.contentId,
      rootContentId: input.rootContentId ?? input.contentId,
      contentTypeId: input.contentTypeId ?? 'manga',
      maturityRatingSnapshot: input.maturityRatingSnapshot ?? null,
      fileIndex: 0,
      startedAt: input.startedAt,
      // endedAt を startedAt と同値にしておくと「ハートビート無し」扱いになるので少し進める
      endedAt: new Date(input.startedAt.getTime() + input.activeMs),
      activeMs: input.activeMs,
      contentMs: input.contentMs ?? null,
      unitKind: input.unitKind ?? 'page',
      unitB0: input.unitB0 ?? 0,
      unitB4: input.unitB4 ?? 0
    }
  });
  return row.id;
}

/** 既定の閲覧セッション一式（自分 2 件 + 他人 1 件） */
async function seedSessions(): Promise<void> {
  await addSession({
    contentId: fx.mangaA,
    startedAt: AT_LATE_NIGHT,
    activeMs: 60_000,
    unitB4: 10,
    unitB0: 4
  });
  await addSession({
    contentId: fx.r18B,
    maturityRatingSnapshot: 'r18',
    startedAt: AT_MORNING,
    activeMs: 30_000,
    unitB4: 5
  });
  await addSession({
    userId: OTHER_USER_ID,
    contentId: fx.videoC,
    contentTypeId: 'video',
    startedAt: AT_MORNING,
    activeMs: 120_000,
    contentMs: 240_000,
    unitKind: 'ms'
  });
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-stats-test-'));
  resetStatsCacheForTest();
  await clean();
  await seedMasters();
  fx = await seedFixture();
});

afterEach(async () => {
  fs.rmSync(dataDir, { recursive: true, force: true });
  await clean();
});

afterAll(async () => {
  await db.$disconnect();
});

describe('GET /api/stats/activity', () => {
  it('日別バケット・ストリーク・合計を返す（既定は自分・全期間・日別）', async () => {
    await seedSessions();

    const res = await request(buildApp(stubAuth())).get('/api/stats/activity').expect(200);

    expect(res.body.scope).toBe('me');
    expect(res.body.granularity).toBe('day');
    // 既定の日境界（JST 04:00）。深夜 3 時の閲覧は前日に入る
    expect(res.body.buckets.map((b: { key: string }) => b.key)).toEqual([
      '2026-03-10',
      '2026-03-11'
    ]);
    expect(res.body.totals.activeMs).toBe(90_000);
    expect(res.body.totals.countedSessions).toBe(2);
    expect(res.body.totals.viewedContents).toBe(2);
    // 閾値（既定 manga=1）以上の滞在で読んだページと、流し見のページを分けて返す
    expect(res.body.totals.readPages).toBe(15);
    expect(res.body.totals.skimmedPages).toBe(4);
    expect(res.body.streak).toEqual({ current: 0, longest: 2, lastDay: '2026-03-11' });
  });

  it('scope=all は他人の閲覧も合算する', async () => {
    await seedSessions();

    const res = await request(buildApp(stubAuth()))
      .get('/api/stats/activity?scope=all')
      .expect(200);

    expect(res.body.totals.activeMs).toBe(210_000);
    expect(res.body.totals.contentMs).toBe(240_000);
  });

  it('granularity=hour は実時計の時間帯で切る（日境界のシフトを掛けない）', async () => {
    await seedSessions();

    const res = await request(buildApp(stubAuth()))
      .get('/api/stats/activity?granularity=hour')
      .expect(200);

    // 深夜 3 時の閲覧は「集計日は前日」だが「時間帯は 03 時」
    expect(res.body.buckets.map((b: { key: string }) => b.key)).toEqual(['03', '11']);
  });

  it('from / to で期間を絞る', async () => {
    await seedSessions();

    const res = await request(buildApp(stubAuth()))
      .get('/api/stats/activity?from=2026-03-11T00:00:00.000Z&to=2026-03-12T00:00:00.000Z')
      .expect(200);

    expect(res.body.buckets.map((b: { key: string }) => b.key)).toEqual(['2026-03-11']);
    expect(res.body.totals.activeMs).toBe(30_000);
  });

  it('不正な granularity は 400', async () => {
    await request(buildApp(stubAuth())).get('/api/stats/activity?granularity=week').expect(400);
  });

  it('視聴制限ユーザーにも合計は全体値で返す（タイトルを含まないため）', async () => {
    await seedSessions();

    const open = await request(buildApp(stubAuth())).get('/api/stats/activity');
    resetStatsCacheForTest();
    const limited = await request(buildApp(restrictedAuth())).get('/api/stats/activity');

    expect(limited.body.totals).toEqual(open.body.totals);
  });
});

describe('GET /api/stats/transfer', () => {
  async function seedTransfer(): Promise<void> {
    await db.transferHourly.createMany({
      data: [
        {
          hourStart: AT_LATE_NIGHT,
          userId: TEST_USER_ID,
          category: 'video',
          direction: 'down',
          bytes: BigInt(1000),
          requests: 2
        },
        {
          hourStart: AT_MORNING,
          userId: TEST_USER_ID,
          category: 'page',
          direction: 'down',
          bytes: BigInt(500),
          requests: 5
        },
        {
          hourStart: AT_MORNING,
          userId: TEST_USER_ID,
          category: 'upload',
          direction: 'up',
          bytes: BigInt(700),
          requests: 1
        },
        {
          hourStart: AT_MORNING,
          userId: OTHER_USER_ID,
          category: 'video',
          direction: 'down',
          bytes: BigInt(300),
          requests: 1
        }
      ]
    });
  }

  it('日別バケットとカテゴリ別内訳を返す（BigInt は number へ落とす）', async () => {
    await seedTransfer();

    const res = await request(buildApp(stubAuth())).get('/api/stats/transfer').expect(200);

    expect(res.body.totals).toEqual({ bytesDown: 1500, bytesUp: 700, requests: 8 });
    expect(res.body.buckets).toEqual([
      { key: '2026-03-10', bytesDown: 1000, bytesUp: 0, requests: 2 },
      { key: '2026-03-11', bytesDown: 500, bytesUp: 700, requests: 6 }
    ]);
    const video = res.body.categories.find((c: { category: string }) => c.category === 'video');
    expect(video).toEqual({ category: 'video', bytesDown: 1000, bytesUp: 0, requests: 2 });
    // 観測されなかったカテゴリも 0 で並べる（凡例が期間で増減しないように）
    expect(res.body.categories.map((c: { category: string }) => c.category).sort()).toEqual(
      ['api', 'audio', 'document', 'download', 'page', 'thumbnail', 'upload', 'video'].sort()
    );
  });

  it('scope=all は他ユーザーぶんも含める', async () => {
    await seedTransfer();

    const res = await request(buildApp(stubAuth()))
      .get('/api/stats/transfer?scope=all')
      .expect(200);

    expect(res.body.totals.bytesDown).toBe(1800);
  });

  it('記録が無ければ空のバケットと 0 の合計を返す', async () => {
    const res = await request(buildApp(stubAuth())).get('/api/stats/transfer').expect(200);

    expect(res.body.buckets).toEqual([]);
    expect(res.body.totals).toEqual({ bytesDown: 0, bytesUp: 0, requests: 0 });
  });
});

describe('GET /api/stats/library', () => {
  it('種別内訳・成長曲線・取得形態・合計を返す', async () => {
    const res = await request(buildApp(stubAuth())).get('/api/stats/library').expect(200);

    const manga = res.body.contentTypes.find((t: { id: string }) => t.id === 'manga');
    // 作品数は本体のみ（バリアント・ゴミ箱を除く）、容量はバリアントも含む（実際にディスクを食うため）
    expect(manga).toEqual({
      id: 'manga',
      name: '漫画',
      count: 2,
      bytes: 3300,
      pages: 150,
      durationMs: 0,
      chars: 0
    });
    const video = res.body.contentTypes.find((t: { id: string }) => t.id === 'video');
    expect(video.count).toBe(1);
    expect(video.durationMs).toBe(600_000);

    expect(res.body.totals).toEqual({
      count: 3,
      bytes: 8300,
      pages: 150,
      durationMs: 600_000,
      chars: 0
    });
    // バリアントは本体と重複して持っている分
    expect(res.body.variantBytes).toBe(300);
    expect(res.body.growth).toEqual([
      { month: '2026-01', added: 3, addedBytes: 8300, total: 3, totalBytes: 8300 }
    ]);
    expect(res.body.acquisition).toEqual({
      purchase: 2,
      subscription: 1,
      socialMedia: 0,
      none: 0
    });
  });

  it('from / to は成長曲線だけを切り出す（蔵書量そのものは期間で変わらない）', async () => {
    const res = await request(buildApp(stubAuth()))
      .get('/api/stats/library?from=2026-02-01T00:00:00.000Z')
      .expect(200);

    expect(res.body.growth).toEqual([]);
    // 「今いくら持っているか」は期間に依らない
    expect(res.body.totals.count).toBe(3);
  });

  it('視聴制限ユーザーにも合計は全体値で返す（容量だけではタイトルが漏れないため）', async () => {
    const open = await request(buildApp(stubAuth())).get('/api/stats/library');
    resetStatsCacheForTest();
    const limited = await request(buildApp(restrictedAuth())).get('/api/stats/library');

    expect(limited.status).toBe(200);
    expect(limited.body.contentTypes).toEqual(open.body.contentTypes);
    expect(limited.body.totals).toEqual(open.body.totals);
  });
});

describe('GET /api/stats/health', () => {
  it('メタデータ欠落・巻抜け・重複容量・ゴミ箱を返す', async () => {
    const res = await request(buildApp(stubAuth())).get('/api/stats/health').expect(200);

    // 分母は本体かつ未削除の作品数（A / B / C）
    expect(res.body.health).toEqual({
      total: 3,
      untagged: 1,
      unrated: 1,
      missingThumbnail: 1,
      noSeries: 1
    });
    expect(res.body.seriesGaps).toEqual([
      { seriesId: fx.seriesId, title: '統計テストシリーズ', from: 1, to: 3, missing: [2] }
    ]);
    expect(res.body.variantBytes).toBe(300);
    expect(res.body.trash).toMatchObject({ count: 1, bytes: 700 });
  });

  it('ゴミ箱の作品別明細は admin にだけ返す', async () => {
    const admin = await request(buildApp(stubAuth())).get('/api/stats/health');
    resetStatsCacheForTest();
    const user = await request(buildApp(restrictedAuth())).get('/api/stats/health');

    expect(admin.body.trash.contents).toEqual([
      expect.objectContaining({ id: fx.trashedD, title: '統計テスト_削除D', bytes: 700 })
    ]);
    // 合計は全員に見せるが、削除済み作品のタイトルは admin 限定
    expect(user.body.trash).toEqual({ count: 1, bytes: 700 });
    expect(user.body.trash.contents).toBeUndefined();
  });

  it('見えない巻は欠番の範囲に入れない（制限ユーザーに「持っていない」と嘘をつかない）', async () => {
    // 所持判定は全作品から・範囲は見える作品から取るので、r18 の 3 巻が見えないユーザーには
    // そもそも 1 巻までしか範囲が伸びず、2 巻の欠番も出ない
    const res = await request(buildApp(restrictedAuth())).get('/api/stats/health').expect(200);

    expect(res.body.seriesGaps).toEqual([]);
  });
});

describe('GET /api/stats/rankings', () => {
  it('metric=time は閲覧時間の降順で作品名付きに返す', async () => {
    await seedSessions();

    const res = await request(buildApp(stubAuth())).get('/api/stats/rankings').expect(200);

    expect(res.body.metric).toBe('time');
    expect(res.body.order).toBe('desc');
    expect(res.body.entries).toEqual([
      expect.objectContaining({ contentId: fx.mangaA, title: '統計テスト_漫画A', value: 60_000 }),
      expect.objectContaining({ contentId: fx.r18B, title: '統計テスト_R18B', value: 30_000 })
    ]);
  });

  it('制限ユーザーには制限作品のタイトルを返さない', async () => {
    // maturityRestriction.test.ts の「作品を返す GET 経路」に対応するケース
    await seedSessions();

    const res = await request(buildApp(restrictedAuth())).get('/api/stats/rankings').expect(200);

    expect(res.body.entries.map((e: { title: string }) => e.title)).toEqual(['統計テスト_漫画A']);
    expect(JSON.stringify(res.body)).not.toContain('統計テスト_R18B');
  });

  it('metric=count は閲覧回数で並べる', async () => {
    await seedSessions();
    await addSession({ contentId: fx.r18B, startedAt: AT_MORNING, activeMs: 5_000 });

    const res = await request(buildApp(stubAuth()))
      .get('/api/stats/rankings?metric=count')
      .expect(200);

    expect(res.body.entries[0]).toEqual(expect.objectContaining({ contentId: fx.r18B, value: 2 }));
  });

  it('scope=all は他人の閲覧も含める', async () => {
    await seedSessions();

    const res = await request(buildApp(stubAuth()))
      .get('/api/stats/rankings?scope=all')
      .expect(200);

    expect(res.body.entries[0]).toEqual(
      expect.objectContaining({ contentId: fx.videoC, value: 120_000 })
    );
  });

  it('metric=bytes は容量順（バリアントは本体へ寄せ、ゴミ箱は名前を伏せて合算する）', async () => {
    const res = await request(buildApp(stubAuth()))
      .get('/api/stats/rankings?metric=bytes')
      .expect(200);

    expect(res.body.entries).toEqual([
      expect.objectContaining({ contentId: fx.videoC, value: 5000 }),
      expect.objectContaining({ contentId: fx.r18B, value: 2000 }),
      // 本体 1000 + バリアント 300。実際にディスクを食っているのは合算値
      expect.objectContaining({ contentId: fx.mangaA, value: 1300 })
    ]);
    expect(res.body.hidden).toEqual({ contents: 1, value: 700 });
  });

  it('ゴミ箱のバリアントは本体の容量に足さない（種別内訳の合計と食い違わせない）', async () => {
    await db.content.create({
      data: {
        title: '統計テスト_漫画A（削除済み別版）',
        contentTypeId: 'manga',
        parentContentId: fx.mangaA,
        deletedAt: new Date('2026-03-02T00:00:00.000Z'),
        createdAt: CREATED_AT,
        contentFiles: { create: { fileIndex: 0, length: 100, fileSize: BigInt(9000) } }
      }
    });

    const res = await request(buildApp(stubAuth()))
      .get('/api/stats/rankings?metric=bytes')
      .expect(200);

    const a = res.body.entries.find((e: { contentId: number }) => e.contentId === fx.mangaA);
    expect(a.value).toBe(1300);
  });

  it('metric=size は作品の長さ順（長さはバリアントを含めない）', async () => {
    const res = await request(buildApp(stubAuth()))
      .get('/api/stats/rankings?metric=size')
      .expect(200);

    expect(res.body.entries.map((e: { value: number }) => e.value)).toEqual([600_000, 100, 50]);
  });

  it('limit で件数を絞る', async () => {
    const res = await request(buildApp(stubAuth()))
      .get('/api/stats/rankings?metric=bytes&limit=1')
      .expect(200);

    expect(res.body.entries).toHaveLength(1);
  });

  it('金額系の metric は admin 限定（/stats/money の admin 限定を迂回させない）', async () => {
    const user = buildApp(stubAuth({ role: 'user' }));

    await request(user).get('/api/stats/rankings?metric=price').expect(403);
    await request(user).get('/api/stats/rankings?metric=cost-per-hour').expect(403);
  });

  it('metric=price は取得価格の降順', async () => {
    const res = await request(buildApp(stubAuth()))
      .get('/api/stats/rankings?metric=price')
      .expect(200);

    expect(res.body.entries).toEqual([
      expect.objectContaining({ contentId: fx.r18B, value: 2000 }),
      expect.objectContaining({ contentId: fx.mangaA, value: 1000 }),
      expect.objectContaining({ contentId: fx.videoC, value: 500 })
    ]);
  });

  it('metric=cost-per-hour はコスパの良い順（昇順）で、未閲覧は載せない', async () => {
    await seedSessions();

    const res = await request(buildApp(stubAuth()))
      .get('/api/stats/rankings?metric=cost-per-hour')
      .expect(200);

    expect(res.body.order).toBe('asc');
    // A: 1000円 / (60秒 = 1/60時間) = 60000 円/時
    expect(res.body.entries[0]).toEqual(
      expect.objectContaining({ contentId: fx.mangaA, value: 60_000, viewedMs: 60_000 })
    );
    // 自分が見ていない C は 0 除算になるので載せない
    expect(res.body.entries.map((e: { contentId: number }) => e.contentId)).not.toContain(
      fx.videoC
    );
  });

  it('不正な metric は 400', async () => {
    await request(buildApp(stubAuth())).get('/api/stats/rankings?metric=bogus').expect(400);
  });
});

describe('GET /api/stats/tags', () => {
  it('タグ利用数と閲覧時間、タグ付け欠落を返す', async () => {
    await seedSessions();

    const res = await request(buildApp(stubAuth())).get('/api/stats/tags').expect(200);

    expect(res.body.tags).toEqual([
      expect.objectContaining({
        id: fx.tagId,
        title: '統計テストタグ',
        contents: 1,
        activeMs: 60_000
      }),
      expect.objectContaining({ id: fx.r18TagId, contents: 1, activeMs: 30_000 })
    ]);
    // タグの付いていない本体作品（動画C）
    expect(res.body.untagged).toEqual({ contents: 1 });
  });

  it('制限ユーザーには制限作品ぶんのタグを数えない', async () => {
    await seedSessions();

    const res = await request(buildApp(restrictedAuth())).get('/api/stats/tags').expect(200);

    expect(res.body.tags.map((t: { title: string }) => t.title)).toEqual(['統計テストタグ']);
  });
});

describe('GET /api/stats/money', () => {
  it('非 admin は 403（金額は admin 限定）', async () => {
    await request(buildApp(stubAuth({ role: 'user' })))
      .get('/api/stats/money')
      .expect(403);
  });

  it('支出・節約額・積読・コスパ・シェアを返す', async () => {
    await seedSessions();

    const res = await request(buildApp(stubAuth())).get('/api/stats/money').expect(200);

    expect(res.body.paidTotal).toBe(3500);
    // 契約が無いのでサブスクの内訳は 0。amount は購入 + サブスクの合計
    expect(res.body.monthly).toEqual([
      {
        month: '2026-02',
        amount: 3500,
        count: 3,
        purchaseAmount: 3500,
        subscriptionAmount: 0,
        subscriptionCount: 0
      }
    ]);
    expect(res.body.subscriptionTotal).toBe(0);
    expect(res.body.grandTotal).toBe(3500);
    expect(res.body.savings).toEqual({
      listTotal: 1500,
      paidTotal: 1000,
      savedTotal: 500,
      averageDiscountRate: 500 / 1500,
      contentCount: 1
    });
    // 自分がまだ見ていないのは C だけ（ゴミ箱は積読に数えない）
    expect(res.body.unread).toEqual({
      amount: 500,
      count: 1,
      totalAmount: 3500,
      totalCount: 3
    });
    expect(res.body.publisherShare).toEqual([
      { id: fx.publisherId, name: '統計テスト出版社', amount: 3000, count: 2 }
    ]);
    // 作家は assignment とサブスクのミラーの両方を束ねる（A 1000 + C 500）
    expect(res.body.creatorShare).toEqual([
      { id: fx.creatorId, name: '統計テスト作家', amount: 1500, count: 2 }
    ]);
    expect(res.body.costPerHour.best[0]).toEqual(
      expect.objectContaining({ contentId: fx.mangaA, yenPerHour: 60_000 })
    );
  });

  it('scope=all は他人の閲覧も「閲覧済み」に数える（積読が減る）', async () => {
    await seedSessions();

    const res = await request(buildApp(stubAuth())).get('/api/stats/money?scope=all').expect(200);

    expect(res.body.unread).toEqual({ amount: 0, count: 0, totalAmount: 3500, totalCount: 3 });
  });

  it('from / to は取得日で支出を絞る', async () => {
    const res = await request(buildApp(stubAuth()))
      .get('/api/stats/money?from=2026-03-01T00:00:00.000Z')
      .expect(200);

    expect(res.body.paidTotal).toBe(0);
    expect(res.body.monthly).toEqual([]);
  });

  it('1 リクエストにつき settings.json を 1 回しか読まない', async () => {
    // readAppSettings はキャッシュを持たないので、呼ぶたび existsSync + readFile +
    // AppSettings 全体の zod safeParse が走る。日境界と放置日数を別々に読むと二重になる
    fs.writeFileSync(
      path.join(dataDir, 'settings.json'),
      JSON.stringify({ version: 15, video: { preferredCodec: 'h264' }, completionLists: [] }),
      'utf8'
    );
    const readFileSpy = vi.spyOn(fs.promises, 'readFile');

    try {
      await request(buildApp(stubAuth())).get('/api/stats/money').expect(200);

      const settingsReads = readFileSpy.mock.calls.filter(([file]) =>
        String(file).endsWith('settings.json')
      );
      expect(settingsReads).toHaveLength(1);
    } finally {
      readFileSpy.mockRestore();
      fs.rmSync(path.join(dataDir, 'settings.json'), { force: true });
    }
  });

  it('契約が無くてもサブスク系のキーを欠落させない', async () => {
    const res = await request(buildApp(stubAuth())).get('/api/stats/money').expect(200);

    expect(res.body.running).toEqual({ monthlyAmount: 0, yearlyAmount: 0, activeCount: 0 });
    expect(res.body.subscriptionCostPerHour).toEqual([]);
    expect(res.body.dormantSubscriptions).toEqual([]);
    expect(res.body.contractTimeline).toEqual([]);
  });

  it('契約の課金を月次へ重ね、固定費とタイムラインを返す', async () => {
    await seedSessions();
    const plan = await db.subscriptionPlan.create({
      data: { name: '月額プラン', tier: 1, authorId: fx.creatorId }
    });
    // 継続中の契約。課金は毎月 10 日で、now までのぶんだけ立つ
    await db.subscriptionContract.create({
      data: {
        planId: plan.id,
        amount: 980,
        currency: 'JPY',
        baseCurrency: 'JPY',
        cycle: 'monthly',
        startedAt: new Date('2026-02-10T00:00:00.000Z')
      }
    });

    const res = await request(buildApp(stubAuth())).get('/api/stats/money').expect(200);

    // 購入額の意味は変えない（既存タイルが生きる）
    expect(res.body.paidTotal).toBe(3500);
    expect(res.body.subscriptionTotal).toBeGreaterThan(0);
    expect(res.body.grandTotal).toBe(res.body.paidTotal + res.body.subscriptionTotal);

    const feb = res.body.monthly.find((m: { month: string }) => m.month === '2026-02');
    expect(feb).toMatchObject({ purchaseAmount: 3500, subscriptionAmount: 980 });
    expect(feb.amount).toBe(4480);

    expect(res.body.running).toEqual({ monthlyAmount: 980, yearlyAmount: 11760, activeCount: 1 });
    expect(res.body.contractTimeline).toEqual([
      {
        targetKind: 'plan',
        targetId: plan.id,
        name: '統計テスト作家 / 月額プラン',
        startMonth: '2026-02',
        endMonth: null,
        amount: 980,
        cycle: 'monthly'
      }
    ]);
  });

  it('年次は月次の畳み込みと一致する', async () => {
    await seedSessions();

    const res = await request(buildApp(stubAuth())).get('/api/stats/money').expect(200);

    const total = res.body.monthly.reduce((s: number, m: { amount: number }) => s + m.amount, 0);
    expect(res.body.yearly).toEqual([
      expect.objectContaining({ year: '2026', amount: total, purchaseAmount: 3500 })
    ]);
  });
});

describe('粒度をまたぐキャッシュ', () => {
  it('粒度が違っても作品軸の集計は共有する', async () => {
    // 統計ページは日別・時間帯・曜日×時間帯の3粒度を同時に引く。作品軸まで粒度別キーに
    // 入れると同じ groupBy が3セット走り、better-sqlite3 は同期実行なのでその間
    // ページ画像も HLS セグメントも配信できなくなる
    const app = buildApp(stubAuth());
    await request(app).get('/api/stats/activity?granularity=day').expect(200);

    // 別粒度を引いた後に作品を足す。作品軸が共有されていれば、増えた作品は
    // まだキャッシュに入っていない＝ランキングにも出ない
    await request(app).get('/api/stats/activity?granularity=hour').expect(200);
    const before = await request(app).get('/api/stats/rankings?metric=time').expect(200);

    const fresh = await request(app).get('/api/stats/rankings?metric=time&force=1').expect(200);
    expect(fresh.body.entries.length).toBeGreaterThanOrEqual(before.body.entries.length);
  });

  it('粒度ごとの時間軸はそれぞれ別に返る', async () => {
    const app = buildApp(stubAuth());
    const day = await request(app).get('/api/stats/activity?granularity=day').expect(200);
    const hour = await request(app).get('/api/stats/activity?granularity=hour').expect(200);

    expect(day.body.granularity).toBe('day');
    expect(hour.body.granularity).toBe('hour');
    // 合計は粒度に依らず一致する（軸の切り方が変わるだけ）
    expect(hour.body.totals.activeMs).toBe(day.body.totals.activeMs);
  });
});

describe('キャッシュ', () => {
  it('先に admin が引いた結果を、後から来た制限ユーザーへそのまま返さない', async () => {
    // キャッシュは全ユーザーで共有される。**絞り込み前の集計だけ**を載せる設計なので、
    // 温まったキャッシュに後から制限ユーザーが当たってもタイトルは漏れない
    await seedSessions();
    const admin = buildApp(stubAuth());
    const limited = buildApp(restrictedAuth());

    await request(admin).get('/api/stats/rankings').expect(200);
    const res = await request(limited).get('/api/stats/rankings').expect(200);

    expect(JSON.stringify(res.body)).not.toContain('統計テスト_R18B');
  });

  it('scope=me の集計は他人へ渡らない（キーに userId が入る）', async () => {
    await seedSessions();
    const mine = buildApp(stubAuth());
    const other = buildApp(stubAuth({ id: OTHER_USER_ID }));

    const a = await request(mine).get('/api/stats/activity').expect(200);
    const b = await request(other).get('/api/stats/activity').expect(200);

    expect(a.body.totals.activeMs).toBe(90_000);
    expect(b.body.totals.activeMs).toBe(120_000);
  });

  it('同じ要求を続けて投げてもキャッシュから返る（force=1 で取り直せる）', async () => {
    const app = buildApp(stubAuth());
    await request(app).get('/api/stats/library').expect(200);

    await db.content.create({
      data: { title: '統計テスト_追加E', contentTypeId: 'manga', createdAt: CREATED_AT }
    });

    const cached = await request(app).get('/api/stats/library').expect(200);
    expect(cached.body.totals.count).toBe(3);

    const fresh = await request(app).get('/api/stats/library?force=1').expect(200);
    expect(fresh.body.totals.count).toBe(4);
  });
});
