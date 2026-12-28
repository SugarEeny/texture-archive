// @vitest-environment node
/**
 * seedInbox の結合テスト（実 DB + 一時 dataDir）。
 * platform / creator / publisher / content と受け皿を無条件に消すため専用 numbered DB（test243）を使う。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../../server/test/createTestApp';
import { findFfmpeg } from '../seedFiles/avGenerate';
import { buildCollectedItems } from './collectedEnvelopes';
import { REMEMBERED_PUBLISHERS, seedInbox, type SeedInboxSummary } from './runSeedInbox';
import { SEED_SNS, SEED_STORES, SEED_SUBSCRIPTIONS } from './seedInboxNames';

const db = createTestDb('test243.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-seed-inbox-'));
const BASE = new Date('2026-11-04T03:00:00.000Z');
let ffmpeg: string | null = null;

beforeAll(async () => {
  ffmpeg = await findFfmpeg();
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

/** seed.ts の冒頭と同じ順で、受け皿とマスタを消して最小のマスタ相当を作る */
async function resetMaster(): Promise<void> {
  await db.collectedFileSet.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.collectedSitePublisher.deleteMany();
  await db.collectedPayment.deleteMany();
  await db.collectedPlan.deleteMany();
  await db.collectedCreatorProfile.deleteMany();
  await db.collectedPublisherProfile.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.publisher.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    update: {},
    create: { id: 'manga', name: '漫画' }
  });
  const types: [string, string][] = [
    ...SEED_STORES.map((n): [string, string] => [n, 'purchase']),
    ...SEED_SUBSCRIPTIONS.map((n): [string, string] => [n, 'subscription']),
    ...SEED_SNS.map((n): [string, string] => [n, 'social_media'])
  ];
  for (const [name, type] of types) await db.platform.create({ data: { name, type } });
  for (const name of ['山田太郎', '佐藤花子', '渡辺凛'])
    await db.creator.create({ data: { name } });
  for (const name of ['星空工房', 'ゲームラボ東京', 'サクラ出版']) {
    await db.publisher.create({ data: { name } });
  }
  for (const store of [SEED_STORES[0], SEED_STORES[1]]) {
    const platform = await db.platform.findUniqueOrThrow({ where: { name: store } });
    for (let i = 1; i <= 3; i++) {
      await db.content.create({
        data: { title: `既存の作品 ${store} ${i}`, contentTypeId: 'manga', platformId: platform.id }
      });
    }
  }
}

beforeEach(async () => {
  await resetMaster();
  fs.rmSync(path.join(dataDir, '.inbox'), { recursive: true, force: true });
});

const items = buildCollectedItems(BASE);
const distinctKeys = new Set(items.map((i) => i.key)).size;

describe('seedInbox', () => {
  let summary: SeedInboxSummary;

  beforeEach(async () => {
    summary = await seedInbox(db, dataDir, { base: BASE, ffmpeg });
  }, 120_000);

  it('採録は鍵の種類数だけ入り、未登録のサイトが仮登録になる', async () => {
    expect(summary.collected).toBe(distinctKeys);
    expect(summary.provisionalPlatforms).toBe(3);
    const provisional = await db.platform.findMany({ where: { provisional: true } });
    // 種別は拡張の申告どおり（サブスクの採録でも封筒の種類からの推定 purchase にならない）
    expect(Object.fromEntries(provisional.map((p) => [p.name, p.type]))).toEqual({
      サンプル新着ストア: 'purchase',
      サンプル新着サブスク: 'subscription',
      サンプル新着SNS: 'social_media'
    });
  });

  it('updated は新しい姿に、kept は元の姿のままになる', async () => {
    const platform = await db.platform.findUniqueOrThrow({ where: { name: SEED_STORES[0] } });
    const updated = await db.collectedMetadata.findUniqueOrThrow({
      where: { platformId_externalId: { platformId: platform.id, externalId: 'SI-0009' } }
    });
    expect(JSON.parse(updated.payload).title).toBe('朝焼けのあとで（完成版）');
    const b = await db.platform.findUniqueOrThrow({ where: { name: SEED_STORES[1] } });
    const kept = await db.collectedMetadata.findUniqueOrThrow({
      where: { platformId_externalId: { platformId: b.id, externalId: 'SI-0010' } }
    });
    expect(JSON.parse(kept.payload).title).toBe('最新の姿のタイトル');
  });

  it('束は complete / pending の件数どおりで、ディスクに置かれている', async () => {
    const kinds = ['images', 'images', 'text', 'other', 'images'];
    const av = ffmpeg ? ['audio', 'video'] : [];
    // 受信待ち 1 件（images 6 枚中 3 枚）を除いた完了の束
    expect(summary.fileSetsPending).toBe(1);
    expect(summary.fileSetsComplete).toBe(kinds.length + av.length);
    const pending = await db.collectedFileSet.findFirstOrThrow({ where: { state: 'pending' } });
    const dir = path.join(dataDir, '.inbox', 'files', String(pending.id));
    expect(fs.readdirSync(dir)).toHaveLength(3);
    const complete = await db.collectedFileSet.findMany({ where: { state: 'complete' } });
    for (const set of complete) {
      const d = path.join(dataDir, '.inbox', 'files', String(set.id));
      expect(fs.readdirSync(d)).toHaveLength(set.fileCount);
    }
  });

  it('サムネイルが保存され、attach した作品に鍵が入る', async () => {
    expect(summary.attached).toBe(2);
    const withThumb = await db.collectedMetadata.count({ where: { thumbnailPath: { not: null } } });
    expect(withThumb).toBeGreaterThan(0);
    const keyed = await db.content.findMany({
      where: { externalId: { in: ['SI-0012', 'SI-0013'] } }
    });
    expect(keyed).toHaveLength(2);
  });

  it('対応付けた支払先のプランがプランマスタへ、画像が Creator へ反映される', async () => {
    const yamada = await db.creator.findFirstOrThrow({ where: { name: '山田太郎' } });
    const plans = await db.subscriptionPlan.findMany({ where: { authorId: yamada.id } });
    expect(plans.length).toBeGreaterThanOrEqual(2);
    expect(plans.some((p) => p.bannerPath)).toBe(true);
    expect(yamada.iconPath).not.toBeNull();
    expect(yamada.coverPath).not.toBeNull();
    // 日本円以外（§25）は主単位の小数のままマスタへ入る
    const rin = await db.creator.findFirstOrThrow({ where: { name: '渡辺凛' } });
    const usd = await db.subscriptionPlan.findMany({
      where: { authorId: rin.id },
      select: { fee: true, currency: true },
      orderBy: { id: 'asc' }
    });
    expect(usd.map((p) => [p.fee?.toNumber(), p.currency])).toEqual([
      [0, 'USD'],
      [3.5, 'USD'],
      [7, 'USD'],
      [22, 'USD']
    ]);
    // 対応を付けない支払先のプランはマスタに作らない
    expect(await db.subscriptionPlan.count()).toBe(
      await db.subscriptionPlan.count({
        where: { authorId: { in: (await db.creator.findMany()).map((c) => c.id) } }
      })
    );
  });

  it('決済・プラン・プロフィールが入り、覚えたパブリッシャーだけ対応がある', async () => {
    expect(summary.payments).toBeGreaterThan(0);
    expect(summary.plans).toBeGreaterThan(0);
    expect(summary.creatorProfiles).toBe(6);
    expect(summary.publisherProfiles).toBe(5);
    expect(await db.collectedSitePublisher.count()).toBe(REMEMBERED_PUBLISHERS.length);
    const publisher = await db.publisher.findFirstOrThrow({ where: { name: '星空工房' } });
    expect(publisher.nameReading).toBe('ホシゾラコウボウ');
  });
});

describe('2 回流す', () => {
  it('掃除が効いて落ちず、同じ件数になる', async () => {
    const first = await seedInbox(db, dataDir, { base: BASE, ffmpeg });
    const stray = path.join(dataDir, '.inbox', 'stray.txt');
    fs.writeFileSync(stray, 'x');
    // seed.ts と同じく、受け皿のテーブルを先に消してから流す
    await resetMaster();
    const second = await seedInbox(db, dataDir, { base: BASE, ffmpeg });
    expect(second).toEqual(first);
    expect(fs.existsSync(stray)).toBe(false);
  }, 120_000);
});
