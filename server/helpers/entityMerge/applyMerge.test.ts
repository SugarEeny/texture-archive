// @vitest-environment node
/**
 * クリエイター・出版社（サークル）・シリーズの統合（`previewMerge` / `applyMerge`）の結合テスト。
 *
 * Series / Publisher 系 / Creator 系・Content を deleteMany するため
 * 専用 numbered DB（test178）を使う（`.claude/rules/testing.md`）。
 * 種別ごとに describe を分けている（series → C8a / publisher → C8b / creator → C8c）。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../test/createTestApp';
import { ensureTestUser, TEST_USER_ID, TEST_ADMIN_ID } from '../../test/stubAuth';
import { HttpError } from '../HttpError';
import { resolveIconAbsolutePath } from '../entityIcon';
import { applyMerge } from './applyMerge';
import { previewMerge } from './previewMerge';
import type { EntityMergeInput } from './types';

const db = createTestDb('test178.db');

function statusOf(fn: () => Promise<unknown>): Promise<number> {
  return fn().then(
    () => 200,
    (e: unknown) => (e instanceof HttpError ? e.status : -1)
  );
}

async function makeSeries(title: string): Promise<number> {
  return (await db.series.create({ data: { title } })).id;
}

async function makeContent(
  seriesId: number | null,
  deletedAt: Date | null = null
): Promise<number> {
  const content = await db.content.create({
    data: {
      title: `作品-${seriesId}-${Math.random()}`,
      contentTypeId: 'manga',
      seriesId,
      deletedAt
    }
  });
  return content.id;
}

async function makePublisher(name: string): Promise<number> {
  return (await db.publisher.create({ data: { name } })).id;
}

/** 出版社 publisherId が紐づく購入作品を1件作る */
async function makePurchase(publisherId: number): Promise<number> {
  const content = await db.content.create({
    data: { title: `購入作品-${publisherId}-${Math.random()}`, contentTypeId: 'manga' }
  });
  await db.contentPurchase.create({ data: { contentId: content.id, publisherId } });
  return content.id;
}

async function makeCreator(
  name: string,
  distinguishingText: string | null = null
): Promise<number> {
  return (await db.creator.create({ data: { name, distinguishingText } })).id;
}

async function makePlainContent(): Promise<number> {
  const content = await db.content.create({
    data: { title: `作品-${Math.random()}`, contentTypeId: 'manga' }
  });
  return content.id;
}

/** contentId に creatorId を creatorTypeId（既定 'author'）で付与する */
async function makeAssignment(
  contentId: number,
  creatorId: number,
  creatorTypeId = 'author'
): Promise<void> {
  await db.contentCreatorAssignment.create({ data: { contentId, creatorId, creatorTypeId } });
}

/** authorId が著者のサブスク作品を1件作る */
async function makeSubscriptionContent(
  authorId: number,
  planId: number | null = null
): Promise<number> {
  const content = await db.content.create({
    data: { title: `サブスク作品-${Math.random()}`, contentTypeId: 'manga' }
  });
  await db.contentSubscription.create({ data: { contentId: content.id, authorId, planId } });
  return content.id;
}

/** authorId が作者の SNS 投稿を1件作る */
async function makeSocialMediaContent(authorId: number): Promise<number> {
  const content = await db.content.create({
    data: { title: `SNS投稿-${Math.random()}`, contentTypeId: 'manga' }
  });
  await db.contentSocialMedia.create({ data: { contentId: content.id, authorId } });
  return content.id;
}

async function makePlan(authorId: number, name: string): Promise<number> {
  return (await db.subscriptionPlan.create({ data: { authorId, name, tier: 1 } })).id;
}

beforeEach(async () => {
  // FK の都合で従属側から消す
  await db.userFavoriteSeries.deleteMany();
  await db.seriesAlias.deleteMany();
  await db.userFavoritePublisher.deleteMany();
  await db.publisherLink.deleteMany();
  await db.publisherAlias.deleteMany();
  await db.userFavoriteCreator.deleteMany();
  await db.creatorLink.deleteMany();
  await db.creatorAlias.deleteMany();
  // ContentPurchase / ContentSubscription / ContentSocialMedia / ContentCreatorAssignment は
  // Content の Cascade で一緒に消える。SubscriptionPlan.authorId は Restrict なので
  // Content を先に消してから消す
  await db.content.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.series.deleteMany();
  await db.publisher.deleteMany();
  await db.creator.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.creatorType.upsert({
    where: { id: 'author' },
    create: { id: 'author', name: '作者' },
    update: {}
  });
  await db.creatorType.upsert({
    where: { id: 'illust' },
    create: { id: 'illust', name: 'イラスト' },
    update: {}
  });
  await ensureTestUser(db, TEST_USER_ID);
  await ensureTestUser(db, TEST_ADMIN_ID);
});

afterAll(async () => {
  await db.$disconnect();
});

describe('series の統合', () => {
  it('自分自身との統合は 400', async () => {
    const a = await makeSeries('シリーズA');
    const input: EntityMergeInput = { fromId: a, toId: a, keepName: 'to' };
    expect(await statusOf(() => previewMerge(db, 'series', input))).toBe(400);
    expect(await statusOf(() => applyMerge(db, 'series', input))).toBe(400);
  });

  it('存在しない id は 404', async () => {
    const a = await makeSeries('シリーズA');
    expect(
      await statusOf(() => previewMerge(db, 'series', { fromId: 99999, toId: a, keepName: 'to' }))
    ).toBe(404);
    expect(
      await statusOf(() => previewMerge(db, 'series', { fromId: a, toId: 99999, keepName: 'to' }))
    ).toBe(404);
  });

  // 変異テスト（実装順序の検算）: applyMerge.ts の呼び出し順を
  // moveRefs/moveAliases → delete から delete → moveRefs/moveAliases へ入れ替えると、
  // この2件と直後の別名テストが red になることを実際に確認し、戻してから報告した
  // （SetNull で作品のシリーズが外れる・Cascade で別名とお気に入りが消える）
  it('作品のシリーズが移る（ゴミ箱の作品も含む）', async () => {
    const from = await makeSeries('旧シリーズ');
    const to = await makeSeries('新シリーズ');
    const alive = await makeContent(from);
    const trashed = await makeContent(from, new Date());

    await applyMerge(db, 'series', { fromId: from, toId: to, keepName: 'to' });

    expect((await db.content.findUnique({ where: { id: alive } }))!.seriesId).toBe(to);
    expect((await db.content.findUnique({ where: { id: trashed } }))!.seriesId).toBe(to);
  });

  it('お気に入りが移り、両方にあれば重複しない', async () => {
    const from = await makeSeries('旧シリーズ');
    const to = await makeSeries('新シリーズ');
    // TEST_USER_ID は from だけをお気に入り → to へ移る
    await db.userFavoriteSeries.create({ data: { userId: TEST_USER_ID, seriesId: from } });
    // TEST_ADMIN_ID は from と to の両方をお気に入り → 重複エラーにならず 1 行のまま
    await db.userFavoriteSeries.create({ data: { userId: TEST_ADMIN_ID, seriesId: from } });
    await db.userFavoriteSeries.create({ data: { userId: TEST_ADMIN_ID, seriesId: to } });

    await applyMerge(db, 'series', { fromId: from, toId: to, keepName: 'to' });

    const favorites = await db.userFavoriteSeries.findMany({ where: { seriesId: to } });
    expect(favorites.map((f) => f.userId).sort()).toEqual([TEST_ADMIN_ID, TEST_USER_ID].sort());
    expect(await db.userFavoriteSeries.count()).toBe(2);
  });

  it('from が持っていた別名が to へ移る', async () => {
    const from = await makeSeries('旧シリーズ');
    const to = await makeSeries('新シリーズ');
    await db.seriesAlias.create({ data: { name: '旧シリーズの通称', seriesId: from } });

    await applyMerge(db, 'series', { fromId: from, toId: to, keepName: 'to' });

    const alias = await db.seriesAlias.findUnique({ where: { name: '旧シリーズの通称' } });
    expect(alias?.seriesId).toBe(to);
  });

  it('生 SQL で入った別名の name_key がひらがなに畳まれている（series / publisher / creator）', async () => {
    const keyOf = async (table: string, name: string) =>
      (
        await db.$queryRawUnsafe<{ name_key: string | null }[]>(
          `SELECT name_key FROM ${table} WHERE name = ?`,
          name
        )
      )[0]?.name_key;

    const sFrom = await makeSeries('カナシリーズ');
    const sTo = await makeSeries('先シリーズ');
    await applyMerge(db, 'series', { fromId: sFrom, toId: sTo, keepName: 'to' });
    expect(await keyOf('series_aliases', 'カナシリーズ')).toBe('かなしりーず');

    const pFrom = await makePublisher('カナサークル');
    const pTo = await makePublisher('先サークル2');
    await applyMerge(db, 'publisher', { fromId: pFrom, toId: pTo, keepName: 'to' });
    expect(await keyOf('publisher_aliases', 'カナサークル')).toBe('かなさーくる');

    const cFrom = await makeCreator('カナ作者');
    const cTo = await makeCreator('先作者2');
    await applyMerge(db, 'creator', { fromId: cFrom, toId: cTo, keepName: 'to' });
    expect(await keyOf('creator_aliases', 'カナ作者')).toBe('かな作者');
  });

  it("keepName='to' なら to のタイトルを保ち、from のタイトルが別名になる", async () => {
    const from = await makeSeries('旧シリーズ');
    const to = await makeSeries('新シリーズ');

    const result = await applyMerge(db, 'series', { fromId: from, toId: to, keepName: 'to' });

    expect(result.finalName).toBe('新シリーズ');
    expect((await db.series.findUnique({ where: { id: to } }))!.title).toBe('新シリーズ');
    const alias = await db.seriesAlias.findUnique({ where: { name: '旧シリーズ' } });
    expect(alias?.seriesId).toBe(to);
  });

  it("keepName='from' なら to のタイトルが差し替わり、to の旧タイトルが別名になる", async () => {
    const from = await makeSeries('旧シリーズ');
    const to = await makeSeries('新シリーズ');

    const result = await applyMerge(db, 'series', { fromId: from, toId: to, keepName: 'from' });

    expect(result.finalName).toBe('旧シリーズ');
    const toRow = await db.series.findUnique({ where: { id: to } });
    expect(toRow?.title).toBe('旧シリーズ');
    // from だった行は消えているので、from.title だった文字列と衝突せずに
    // to の新タイトルとして書き込めている（Series.title の unique と衝突しないこと）
    expect(await db.series.count({ where: { title: '旧シリーズ' } })).toBe(1);
    const alias = await db.seriesAlias.findUnique({ where: { name: '新シリーズ' } });
    expect(alias?.seriesId).toBe(to);
  });

  it('下見と実行の finalName・newAliases・counts が一致する（下見 = 実行）', async () => {
    const from = await makeSeries('旧シリーズ');
    const to = await makeSeries('新シリーズ');
    await makeContent(from);
    await db.userFavoriteSeries.create({ data: { userId: TEST_USER_ID, seriesId: from } });
    await db.seriesAlias.create({ data: { name: '旧シリーズの通称', seriesId: from } });
    const input: EntityMergeInput = { fromId: from, toId: to, keepName: 'to' };

    const preview = await previewMerge(db, 'series', input);
    const applied = await applyMerge(db, 'series', input);

    expect(applied.finalName).toBe(preview.finalName);
    expect(applied.newAliases).toEqual(preview.newAliases);
    expect(applied.counts).toEqual(preview.counts);
    expect(preview.counts).toEqual({ contents: 1, favorites: 1, aliases: 1 });
  });

  it('下見は何も書き込まない', async () => {
    const from = await makeSeries('旧シリーズ');
    const to = await makeSeries('新シリーズ');
    const contentId = await makeContent(from);

    await previewMerge(db, 'series', { fromId: from, toId: to, keepName: 'to' });

    expect(await db.series.count({ where: { id: from } })).toBe(1);
    expect((await db.content.findUnique({ where: { id: contentId } }))!.seriesId).toBe(from);
  });

  // 「両者のタイトルが同じ（同名別人の統合）なら別名を足さない」は Series では結合テストにできない
  // — Series.title は DB 全体で一意なので、そもそも同じタイトルの 2 行を作れない
  // （Creator は distinguishingText 込みで一意なので C8c では同名別人が実在しうる）。
  // 名前決定のロジック自体は mergePlan.test.ts（純粋関数）で検証済み
});

describe('publisher の統合', () => {
  it('購入作品の出版社が移る', async () => {
    const from = await makePublisher('元サークル');
    const to = await makePublisher('先サークル');
    const contentId = await makePurchase(from);

    await applyMerge(db, 'publisher', { fromId: from, toId: to, keepName: 'to' });

    const purchase = await db.contentPurchase.findUnique({ where: { contentId } });
    expect(purchase?.publisherId).toBe(to);
  });

  it('お気に入りが移り、両方にあれば重複しない', async () => {
    const from = await makePublisher('元サークル');
    const to = await makePublisher('先サークル');
    await db.userFavoritePublisher.create({ data: { userId: TEST_USER_ID, publisherId: from } });
    await db.userFavoritePublisher.create({ data: { userId: TEST_ADMIN_ID, publisherId: from } });
    await db.userFavoritePublisher.create({ data: { userId: TEST_ADMIN_ID, publisherId: to } });

    await applyMerge(db, 'publisher', { fromId: from, toId: to, keepName: 'to' });

    const favorites = await db.userFavoritePublisher.findMany({ where: { publisherId: to } });
    expect(favorites.map((f) => f.userId).sort()).toEqual([TEST_ADMIN_ID, TEST_USER_ID].sort());
    expect(await db.userFavoritePublisher.count()).toBe(2);
  });

  it('リンクの URL 重複が捨てられ、残りが to の後ろへ元の順で付く', async () => {
    const from = await makePublisher('元サークル');
    const to = await makePublisher('先サークル');
    await db.publisherLink.create({
      data: { publisherId: to, url: 'https://a.example/', sortOrder: 0 }
    });
    // from の1件目は to と URL 完全一致 → 捨てる
    await db.publisherLink.create({
      data: { publisherId: from, url: 'https://a.example/', sortOrder: 0 }
    });
    // from の2件目は重複しない → to の最後尾へ
    await db.publisherLink.create({
      data: { publisherId: from, url: 'https://b.example/', sortOrder: 1 }
    });

    await applyMerge(db, 'publisher', { fromId: from, toId: to, keepName: 'to' });

    const links = await db.publisherLink.findMany({
      where: { publisherId: to },
      orderBy: { sortOrder: 'asc' }
    });
    expect(links.map((l) => l.url)).toEqual(['https://a.example/', 'https://b.example/']);
    // 捨てた重複行は from の削除で Cascade により消え、複製されずに残る
    expect(await db.publisherLink.count()).toBe(2);
  });

  it('to がアイコンを持っていれば to のまま', async () => {
    const from = await makePublisher('元サークル');
    const to = await makePublisher('先サークル');
    await db.publisher.update({
      where: { id: from },
      data: { iconPath: `publishers/${from}/icon.png` }
    });
    await db.publisher.update({
      where: { id: to },
      data: { iconPath: `publishers/${to}/icon.png` }
    });

    await applyMerge(db, 'publisher', { fromId: from, toId: to, keepName: 'to' });

    expect((await db.publisher.findUnique({ where: { id: to } }))!.iconPath).toBe(
      `publishers/${to}/icon.png`
    );
  });

  it('to にアイコンが無ければ from のものを文字列のまま引き継ぐ（ファイルは動かさない）', async () => {
    const from = await makePublisher('元サークル');
    const to = await makePublisher('先サークル');
    await db.publisher.update({
      where: { id: from },
      data: { iconPath: `publishers/${from}/icon.png` }
    });

    await applyMerge(db, 'publisher', { fromId: from, toId: to, keepName: 'to' });

    // to.id ではなく from.id のディレクトリを指す文字列のまま（ファイルを動かしていない証拠）
    expect((await db.publisher.findUnique({ where: { id: to } }))!.iconPath).toBe(
      `publishers/${from}/icon.png`
    );
  });

  // DELETE /publishers/:id はアイコンファイルを消さない（server/routes/publishers.ts で確認済み）ため、
  // from を削除してもファイル実体は残り、引き継いだ iconPath がそのまま配信経路で読める
  it('引き継いだアイコンのファイルが配信経路と同じ解決方法で実際に読める', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-entity-merge-icon-'));
    try {
      const from = await makePublisher('元サークル');
      const to = await makePublisher('先サークル');
      const iconPath = `publishers/${from}/icon.png`;
      fs.mkdirSync(path.dirname(path.join(dataDir, iconPath)), { recursive: true });
      fs.writeFileSync(path.join(dataDir, iconPath), 'dummy-icon-bytes');
      await db.publisher.update({ where: { id: from }, data: { iconPath } });

      await applyMerge(db, 'publisher', { fromId: from, toId: to, keepName: 'to' });

      const updatedTo = await db.publisher.findUnique({ where: { id: to } });
      expect(updatedTo?.iconPath).toBe(iconPath);
      // /api/media/publishers/:id/icon（server/routes/media.ts）はこの関数で
      // iconPath を絶対パスへ解決してから配信する。同じ関数で読めることを確かめる
      const absolutePath = resolveIconAbsolutePath(dataDir, updatedTo!.iconPath!);
      expect(fs.readFileSync(absolutePath, 'utf8')).toBe('dummy-icon-bytes');
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('from が持っていた別名が to へ移る', async () => {
    const from = await makePublisher('元サークル');
    const to = await makePublisher('先サークル');
    await db.publisherAlias.create({ data: { name: '元サークルの通称', publisherId: from } });

    await applyMerge(db, 'publisher', { fromId: from, toId: to, keepName: 'to' });

    const alias = await db.publisherAlias.findUnique({ where: { name: '元サークルの通称' } });
    expect(alias?.publisherId).toBe(to);
  });

  it("keepName='from' なら to の名前が差し替わり、to の旧名が別名になる", async () => {
    const from = await makePublisher('元サークル');
    const to = await makePublisher('先サークル');

    const result = await applyMerge(db, 'publisher', { fromId: from, toId: to, keepName: 'from' });

    expect(result.finalName).toBe('元サークル');
    const toRow = await db.publisher.findUnique({ where: { id: to } });
    expect(toRow?.name).toBe('元サークル');
    expect(await db.publisher.count({ where: { name: '元サークル' } })).toBe(1);
    const alias = await db.publisherAlias.findUnique({ where: { name: '先サークル' } });
    expect(alias?.publisherId).toBe(to);
  });

  it('下見と実行の finalName・newAliases・counts が一致する（下見 = 実行）', async () => {
    const from = await makePublisher('元サークル');
    const to = await makePublisher('先サークル');
    await makePurchase(from);
    await db.userFavoritePublisher.create({ data: { userId: TEST_USER_ID, publisherId: from } });
    await db.publisherLink.create({
      data: { publisherId: from, url: 'https://a.example/', sortOrder: 0 }
    });
    await db.publisherAlias.create({ data: { name: '元サークルの通称', publisherId: from } });
    const input: EntityMergeInput = { fromId: from, toId: to, keepName: 'to' };

    const preview = await previewMerge(db, 'publisher', input);
    const applied = await applyMerge(db, 'publisher', input);

    expect(applied.finalName).toBe(preview.finalName);
    expect(applied.newAliases).toEqual(preview.newAliases);
    expect(applied.counts).toEqual(preview.counts);
    expect(preview.counts).toEqual({ contents: 1, favorites: 1, links: 1, aliases: 1 });
  });

  it('下見は何も書き込まない', async () => {
    const from = await makePublisher('元サークル');
    const to = await makePublisher('先サークル');
    const contentId = await makePurchase(from);

    await previewMerge(db, 'publisher', { fromId: from, toId: to, keepName: 'to' });

    expect(await db.publisher.count({ where: { id: from } })).toBe(1);
    const purchase = await db.contentPurchase.findUnique({ where: { contentId } });
    expect(purchase?.publisherId).toBe(from);
  });
  it('サイト上の ID の対応表と、プロフィールの受け皿の反映先が to へ移る', async () => {
    // 移さないと Cascade で対応が消え、SetNull で反映済みの印が消えて人が消した値が次の投函で戻る（§21）
    const from = await makePublisher('元サークル');
    const to = await makePublisher('先サークル');
    const platform = await db.platform.create({
      data: { name: `販売サイト-${Math.random()}`, type: 'purchase' }
    });
    const mapping = await db.collectedSitePublisher.create({
      data: { platformId: platform.id, publisherExternalId: 'circle-1', publisherId: from }
    });
    const profile = await db.collectedPublisherProfile.create({
      data: {
        platformId: platform.id,
        publisherExternalId: 'circle-1',
        name: '元サークル',
        reflectedPublisherId: from,
        reflectedNameReading: 'モトサークル',
        lastSeenAt: new Date()
      }
    });

    await applyMerge(db, 'publisher', { fromId: from, toId: to, keepName: 'to' });

    const movedMapping = await db.collectedSitePublisher.findUnique({ where: { id: mapping.id } });
    expect(movedMapping?.publisherId).toBe(to);
    const movedProfile = await db.collectedPublisherProfile.findUnique({
      where: { id: profile.id }
    });
    expect(movedProfile?.reflectedPublisherId).toBe(to);
    expect(movedProfile?.reflectedNameReading).toBe('モトサークル');
    await db.platform.delete({ where: { id: platform.id } });
  });

  it('読みは to を優先し、to が空なら from を引き継ぐ', async () => {
    const fromA = await makePublisher('元サークルA');
    const toA = await makePublisher('先サークルA');
    await db.publisher.update({ where: { id: fromA }, data: { nameReading: 'モトエー' } });
    await db.publisher.update({ where: { id: toA }, data: { nameReading: 'さきえー' } });
    await applyMerge(db, 'publisher', { fromId: fromA, toId: toA, keepName: 'to' });
    expect((await db.publisher.findUnique({ where: { id: toA } }))?.nameReading).toBe('さきえー');

    const fromB = await makePublisher('元サークルB');
    const toB = await makePublisher('先サークルB');
    await db.publisher.update({ where: { id: fromB }, data: { nameReading: 'モトビー' } });
    await applyMerge(db, 'publisher', { fromId: fromB, toId: toB, keepName: 'to' });
    expect((await db.publisher.findUnique({ where: { id: toB } }))?.nameReading).toBe('モトビー');
  });
});

describe('creator の統合', () => {
  it('「別の人」の印は残る側へ移り、id の小さい順に直る。統合した 2 人の間の印は消える', async () => {
    const small = await makeCreator('小さい id');
    const to = await makeCreator('残る側');
    const both = await makeCreator('両方と別人');
    const large = await makeCreator('大きい id');
    const from = await makeCreator('消える側');
    await db.separateCreatorPair.createMany({
      data: [
        { lowId: small, highId: from },
        { lowId: to, highId: from },
        { lowId: to, highId: both },
        { lowId: both, highId: from },
        { lowId: large, highId: from }
      ]
    });

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    const pairs = await db.separateCreatorPair.findMany({
      orderBy: [{ lowId: 'asc' }, { highId: 'asc' }]
    });
    expect(pairs.map((p) => [p.lowId, p.highId])).toEqual([
      [small, to],
      [to, both],
      [to, large]
    ]);
  });

  it('決済の支払先の対応表（CollectedPayeeCreator）が to へ移る', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    const platform = await db.platform.create({
      data: { name: `支援サイト-${Math.random()}`, type: 'subscription' }
    });
    await db.collectedPayeeCreator.create({
      data: { platformId: platform.id, payeeExternalId: 'payee-1', creatorId: from }
    });

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    const link = await db.collectedPayeeCreator.findUnique({
      where: { platformId_payeeExternalId: { platformId: platform.id, payeeExternalId: 'payee-1' } }
    });
    expect(link?.creatorId).toBe(to);
    await db.platform.delete({ where: { id: platform.id } });
  });

  it('付与が to へ移る', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    const contentId = await makePlainContent();
    await makeAssignment(contentId, from);

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    const assignment = await db.contentCreatorAssignment.findUnique({
      where: {
        contentId_creatorId_creatorTypeId: { contentId, creatorId: to, creatorTypeId: 'author' }
      }
    });
    expect(assignment).not.toBeNull();
  });

  it('同じ作品・同じ役割の付与が両方にあれば1行に畳まれる', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    const contentId = await makePlainContent();
    await makeAssignment(contentId, from, 'author');
    await makeAssignment(contentId, to, 'author');

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    expect(await db.contentCreatorAssignment.count({ where: { contentId } })).toBe(1);
  });

  it('同じ作品でも役割が違えば両方残る', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    const contentId = await makePlainContent();
    await makeAssignment(contentId, from, 'author');
    await makeAssignment(contentId, to, 'illust');

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    const assignments = await db.contentCreatorAssignment.findMany({ where: { contentId } });
    expect(assignments.map((a) => a.creatorTypeId).sort()).toEqual(['author', 'illust']);
    expect(assignments.every((a) => a.creatorId === to)).toBe(true);
  });

  it('サブスク・SNS の作者が to へ移る', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    const subscriptionContentId = await makeSubscriptionContent(from);
    const socialContentId = await makeSocialMediaContent(from);

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    const subscription = await db.contentSubscription.findUnique({
      where: { contentId: subscriptionContentId }
    });
    const social = await db.contentSocialMedia.findUnique({
      where: { contentId: socialContentId }
    });
    expect(subscription?.authorId).toBe(to);
    expect(social?.authorId).toBe(to);
  });

  it('購入の作者が to へ移り、下見の作品数にも数える', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    const content = await db.content.create({
      data: { title: '購入作品', contentTypeId: 'manga' }
    });
    await db.contentPurchase.create({ data: { contentId: content.id, authorId: from } });

    const preview = await previewMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });
    expect(preview.counts.contents).toBe(1);
    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    const purchase = await db.contentPurchase.findUnique({ where: { contentId: content.id } });
    expect(purchase?.authorId).toBe(to);
    expect(purchase?.publisherId).toBeNull();
  });

  it('購読プランが to へ移る', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    const planId = await makePlan(from, 'ベーシック');

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    expect((await db.subscriptionPlan.findUnique({ where: { id: planId } }))!.authorId).toBe(to);
  });

  it('同じ名前の購読プランが両方にあれば下見・実行ともに409', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    const fromPlanId = await makePlan(from, 'ベーシック');
    await makePlan(to, 'ベーシック');
    const input: EntityMergeInput = { fromId: from, toId: to, keepName: 'to' };

    expect(await statusOf(() => previewMerge(db, 'creator', input))).toBe(409);
    expect(await statusOf(() => applyMerge(db, 'creator', input))).toBe(409);
    // 実行が本当に何もしていないことも確かめる（下見のエラーで実行ボタンを止める設計の裏取り）
    expect((await db.subscriptionPlan.findUnique({ where: { id: fromPlanId } }))!.authorId).toBe(
      from
    );
    expect(await db.creator.count({ where: { id: from } })).toBe(1);
  });

  it('改名すると (name, distinguishingText) が第三者と衝突する場合は409', async () => {
    // 第三者が (name='X', dt='Y') を既に持っている状態で、
    // keepName='from' により to の名前が 'X' へ、dt はそのまま 'Y' で変わらないため衝突する
    await makeCreator('X', 'Y');
    const from = await makeCreator('X', 'Z');
    const to = await makeCreator('先クリエイター', 'Y');
    const input: EntityMergeInput = { fromId: from, toId: to, keepName: 'from' };

    expect(await statusOf(() => previewMerge(db, 'creator', input))).toBe(409);
    expect(await statusOf(() => applyMerge(db, 'creator', input))).toBe(409);
  });

  it('お気に入りが移り、両方にあれば重複しない', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    await db.userFavoriteCreator.create({ data: { userId: TEST_USER_ID, creatorId: from } });
    await db.userFavoriteCreator.create({ data: { userId: TEST_ADMIN_ID, creatorId: from } });
    await db.userFavoriteCreator.create({ data: { userId: TEST_ADMIN_ID, creatorId: to } });

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    const favorites = await db.userFavoriteCreator.findMany({ where: { creatorId: to } });
    expect(favorites.map((f) => f.userId).sort()).toEqual([TEST_ADMIN_ID, TEST_USER_ID].sort());
    expect(await db.userFavoriteCreator.count()).toBe(2);
  });

  it('リンクの URL 重複が捨てられ、残りが to の後ろへ元の順で付く', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    await db.creatorLink.create({
      data: { creatorId: to, url: 'https://a.example/', sortOrder: 0 }
    });
    await db.creatorLink.create({
      data: { creatorId: from, url: 'https://a.example/', sortOrder: 0 }
    });
    await db.creatorLink.create({
      data: { creatorId: from, url: 'https://b.example/', sortOrder: 1 }
    });

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    const links = await db.creatorLink.findMany({
      where: { creatorId: to },
      orderBy: { sortOrder: 'asc' }
    });
    expect(links.map((l) => l.url)).toEqual(['https://a.example/', 'https://b.example/']);
    expect(await db.creatorLink.count()).toBe(2);
  });

  it('to がアイコンを持っていれば to のまま、無ければ from を引き継ぐ', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    await db.creator.update({
      where: { id: from },
      data: { iconPath: `creators/${from}/icon.png` }
    });

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    expect((await db.creator.findUnique({ where: { id: to } }))!.iconPath).toBe(
      `creators/${from}/icon.png`
    );
  });

  it('to にカバーが無ければ from のカバーを文字列のまま引き継ぐ', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    await db.creator.update({
      where: { id: from },
      data: { coverPath: `creator-covers/${from}/banner-aaa.png` }
    });

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    expect((await db.creator.findUnique({ where: { id: to } }))!.coverPath).toBe(
      `creator-covers/${from}/banner-aaa.png`
    );
  });

  it('to がカバーを持っていれば to のまま（アイコンの有無とは独立に決まる）', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    await db.creator.update({
      where: { id: from },
      data: { iconPath: `creators/${from}/icon.png`, coverPath: `creator-covers/${from}/a.png` }
    });
    await db.creator.update({
      where: { id: to },
      data: { coverPath: `creator-covers/${to}/b.png` }
    });

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    const merged = await db.creator.findUnique({ where: { id: to } });
    expect(merged!.coverPath).toBe(`creator-covers/${to}/b.png`);
    expect(merged!.iconPath).toBe(`creators/${from}/icon.png`);
  });

  it.each([
    { to: null, from: true, expected: true },
    { to: false, from: true, expected: false },
    { to: null, from: false, expected: false },
    { to: true, from: null, expected: true }
  ])('成人向け: to=$to・from=$from なら to は $expected（未設定のときだけ引き継ぐ）', async (c) => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    await db.creator.update({ where: { id: from }, data: { adult: c.from } });
    await db.creator.update({ where: { id: to }, data: { adult: c.to } });

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    expect((await db.creator.findUnique({ where: { id: to } }))!.adult).toBe(c.expected);
  });

  it('プロフィールの受け皿の反映先（reflectedCreatorId）が to へ移る', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    const platform = await db.platform.create({
      data: { name: `支援サイト-${Math.random()}`, type: 'subscription' }
    });
    const profile = await db.collectedCreatorProfile.create({
      data: {
        platformId: platform.id,
        creatorExternalId: 'creator-1',
        name: '元クリエイター',
        reflectedCreatorId: from,
        reflectedLinks: '["https://a.example/"]',
        lastSeenAt: new Date()
      }
    });

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    const moved = await db.collectedCreatorProfile.findUnique({ where: { id: profile.id } });
    expect(moved?.reflectedCreatorId).toBe(to);
    expect(moved?.reflectedLinks).toBe('["https://a.example/"]');
    await db.platform.delete({ where: { id: platform.id } });
  });

  it('from が持っていた to と同じ名前の別名は、移動後に正の名前と衝突するため掃除される', async () => {
    const to = await makeCreator('花子');
    const from = await makeCreator('太郎');
    // Creator は他人の本名と同じ別名を持てる。from が to の名前を別名として持っていたケース
    await db.creatorAlias.create({ data: { name: '花子', creatorId: from } });

    const result = await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    expect(result.finalName).toBe('花子');
    // 「太郎」（消えた側の名前）は別名として残るが、「花子」（正の名前と同じ）は残らない
    expect(
      await db.creatorAlias.findUnique({
        where: { name_creatorId: { name: '花子', creatorId: to } }
      })
    ).toBeNull();
    const keptAlias = await db.creatorAlias.findUnique({
      where: { name_creatorId: { name: '太郎', creatorId: to } }
    });
    expect(keptAlias).not.toBeNull();
  });

  it('両者の名前が同じ（同名別人の統合）なら別名を足さない', async () => {
    const from = await makeCreator('山田太郎', 'A');
    const to = await makeCreator('山田太郎', 'B');

    const result = await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    expect(result.finalName).toBe('山田太郎');
    expect(result.newAliases).toEqual([]);
    expect(await db.creatorAlias.count({ where: { creatorId: to } })).toBe(0);
    // distinguishingText は同名別人の統合でも to のまま変わらない
    expect((await db.creator.findUnique({ where: { id: to } }))!.distinguishingText).toBe('B');
  });

  it('作品件数（contents）は付与・サブスク・SNS の作品を重複なく数える', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    const assigned = await makePlainContent();
    await makeAssignment(assigned, from);
    await makeSubscriptionContent(from);
    await makeSocialMediaContent(from);

    const preview = await previewMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    expect(preview.counts.contents).toBe(3);
  });

  it('下見と実行の finalName・newAliases・counts が一致する（下見 = 実行）', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    const assigned = await makePlainContent();
    await makeAssignment(assigned, from);
    await db.userFavoriteCreator.create({ data: { userId: TEST_USER_ID, creatorId: from } });
    await db.creatorLink.create({
      data: { creatorId: from, url: 'https://a.example/', sortOrder: 0 }
    });
    await db.creatorAlias.create({ data: { name: '元クリエイターの通称', creatorId: from } });
    await makePlan(from, 'ベーシック');
    const input: EntityMergeInput = { fromId: from, toId: to, keepName: 'to' };

    const preview = await previewMerge(db, 'creator', input);
    const applied = await applyMerge(db, 'creator', input);

    expect(applied.finalName).toBe(preview.finalName);
    expect(applied.newAliases).toEqual(preview.newAliases);
    expect(applied.counts).toEqual(preview.counts);
    expect(preview.counts).toEqual({ contents: 1, favorites: 1, links: 1, plans: 1, aliases: 1 });
  });

  it('下見は何も書き込まない', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    const contentId = await makePlainContent();
    await makeAssignment(contentId, from);

    await previewMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    expect(await db.creator.count({ where: { id: from } })).toBe(1);
    const assignment = await db.contentCreatorAssignment.findUnique({
      where: {
        contentId_creatorId_creatorTypeId: { contentId, creatorId: from, creatorTypeId: 'author' }
      }
    });
    expect(assignment).not.toBeNull();
  });

  // 変異テスト（実装順序の検算）: applyMerge.ts の呼び出し順を
  // moveRefs/moveAliases → delete から delete → moveRefs/moveAliases へ入れ替えると、
  // 付与（Cascade で消える）・お気に入り（Cascade で消える）・別名（Cascade で消える）が
  // 全て失われてこのテストが red になることを実際に確認し、戻してから報告した
  it('参照付け替え前に from を削除すると、付与・お気に入り・別名が失われる（順序の回帰テスト）', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    const contentId = await makePlainContent();
    await makeAssignment(contentId, from);
    await db.userFavoriteCreator.create({ data: { userId: TEST_USER_ID, creatorId: from } });
    await db.creatorAlias.create({ data: { name: '元クリエイターの通称', creatorId: from } });

    await applyMerge(db, 'creator', { fromId: from, toId: to, keepName: 'to' });

    const assignment = await db.contentCreatorAssignment.findUnique({
      where: {
        contentId_creatorId_creatorTypeId: { contentId, creatorId: to, creatorTypeId: 'author' }
      }
    });
    expect(assignment).not.toBeNull();
    expect(await db.userFavoriteCreator.count({ where: { creatorId: to } })).toBe(1);
    const alias = await db.creatorAlias.findUnique({
      where: { name_creatorId: { name: '元クリエイターの通称', creatorId: to } }
    });
    expect(alias).not.toBeNull();
  });
});
