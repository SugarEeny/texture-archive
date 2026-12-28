// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../prismaClient';
import { ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';
import { applyMerge } from './applyMerge';
import { previewMerge } from './previewMerge';

const testDbPath = path.resolve(__dirname, '../../../prisma/test113.db');
const db = createDb(`file:${testDbPath}`);
let dataDir: string;
let platformId = 0;

async function makeWork(name: string, over: Record<string, unknown> = {}): Promise<number> {
  const c = await db.content.create({
    data: { title: name, contentTypeId: 'manga', path: `contents/other/${name}`, ...over }
  });
  const dir = path.join(dataDir, `contents/other/${name}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'book.cbz'), 'x');
  return c.id;
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-merge-'));
  await ensureTestUser(db);
  // ViewSession.contentId は SetNull なので作品を消しても行は残る。明示的に消す
  await db.viewSession.deleteMany();
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.tag.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  // 作品IDの複合 unique を絡めた統合のテスト用。Content から Restrict で
  // 参照されるので、消す順序を気にしなくてよいよう upsert して残す
  platformId = (
    await db.platform.upsert({
      where: { name: 'テスト販売所' },
      create: { name: 'テスト販売所', type: 'purchase' },
      update: {}
    })
  ).id;
});
afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));
afterAll(async () => {
  await db.$disconnect();
});

describe('previewMerge', () => {
  it('差分と、消える側から移るものの件数を返す', async () => {
    const keep = await makeWork('k', { score: 3 });
    const drop = await makeWork('d', { score: 5 });
    const tag = await db.tag.create({ data: { title: 'SF' } });
    await db.contentTagAssignment.create({ data: { contentId: drop, tagId: tag.id } });
    await db.contentBookmark.create({
      data: { contentId: drop, userId: TEST_USER_ID, fileIndex: 0, positionStart: 1 }
    });

    const p = await previewMerge(db, { keepId: keep, dropId: drop });
    expect(p.ok).toBe(true);
    expect(p.diff.find((f) => f.key === 'score')!.same).toBe(false);
    expect(p.counts.bookmarks).toBe(1);
    expect(p.counts.tags).toBe(1);
  });

  it('同じ作品どうしは拒む', async () => {
    const a = await makeWork('a');
    const p = await previewMerge(db, { keepId: a, dropId: a });
    expect(p.ok).toBe(false);
  });

  describe('日付欄の呼び名', () => {
    // 呼び名は「残す側（keep）」の種別で決まる。select に子テーブルの有無を足して
    // resolvePlatformType（contentMapper/shared）→ releaseDateLabelOf に通す実配線の検算
    it('残す側が買い切りの作品なら「発売日」', async () => {
      const keep = await makeWork('k');
      const drop = await makeWork('d');
      const publisher = await db.publisher.upsert({
        where: { name: 'サンプル出版' },
        create: { name: 'サンプル出版' },
        update: {}
      });
      await db.contentPurchase.create({ data: { contentId: keep, publisherId: publisher.id } });

      const p = await previewMerge(db, { keepId: keep, dropId: drop });
      expect(p.diff.find((f) => f.key === 'releaseDate')!.label).toBe('発売日');
    });

    it('残す側が SNS の作品なら「投稿日」', async () => {
      const keep = await makeWork('k');
      const drop = await makeWork('d');
      // Creator の unique は [name, distinguishingText] の複合。distinguishingText が
      // null どうしは SQLite では別行として通る（Publisher の name 単独 unique と違い衝突しない）
      const author = await db.creator.create({ data: { name: 'SNS作者' } });
      await db.contentSocialMedia.create({ data: { contentId: keep, authorId: author.id } });

      const p = await previewMerge(db, { keepId: keep, dropId: drop });
      expect(p.diff.find((f) => f.key === 'releaseDate')!.label).toBe('投稿日');
    });

    it('種別が分からなければ中立語「リリース日」', async () => {
      const keep = await makeWork('k');
      const drop = await makeWork('d');

      const p = await previewMerge(db, { keepId: keep, dropId: drop });
      expect(p.diff.find((f) => f.key === 'releaseDate')!.label).toBe('リリース日');
    });
  });

  it('実体を貸している作品は消せない', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    const borrower = await makeWork('b');
    await db.content.update({ where: { id: borrower }, data: { fileSourceContentId: drop } });
    const p = await previewMerge(db, { keepId: keep, dropId: drop });
    expect(p.ok).toBe(false);
    expect(p.message).toContain('参照');
  });
});

describe('applyMerge', () => {
  it('消える側を削除して 1 件にする', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt: {} });
    expect(await db.content.count({ where: { id: drop } })).toBe(0);
    expect(await db.content.count({ where: { id: keep } })).toBe(1);
  });

  it('消える側のファイルも消す', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt: {} });
    expect(fs.existsSync(path.join(dataDir, 'contents/other/d'))).toBe(false);
    expect(fs.existsSync(path.join(dataDir, 'contents/other/k', 'book.cbz'))).toBe(true);
  });

  it('採用した項目を残す側へ書き込む', async () => {
    const keep = await makeWork('k', { score: 3 });
    const drop = await makeWork('d', { score: 5 });
    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt: { score: 'drop' } });
    expect((await db.content.findUnique({ where: { id: keep } }))!.score).toBe(5);
  });

  it('紹介文を消える側から採ると残す側へ書き込む（全体 omit を越えて読めている）', async () => {
    const keep = await makeWork('k', { description: null });
    const drop = await makeWork('d', { description: '消える側の紹介' });
    const p = await previewMerge(db, { keepId: keep, dropId: drop });
    expect(p.diff.find((f) => f.key === 'description')!.dropValue).toBe('消える側の紹介');

    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt: { description: 'drop' } });
    const row = await db.content.findUnique({ where: { id: keep }, omit: { description: false } });
    expect(row!.description).toBe('消える側の紹介');
  });

  it('日付を消える側から採ると時刻も一緒に書き込む', async () => {
    const keep = await makeWork('k', { releaseDate: new Date('2023-10-17') });
    const drop = await makeWork('d', {
      releaseDate: new Date('2023-10-17'),
      releasedAt: new Date('2023-10-17T14:52:41Z')
    });
    await applyMerge(db, dataDir, {
      keepId: keep,
      dropId: drop,
      adopt: { releaseDate: 'drop' }
    });
    const row = await db.content.findUnique({ where: { id: keep } });
    expect(row!.releasedAt!.toISOString()).toBe('2023-10-17T14:52:41.000Z');
  });

  it('タグを統合できる', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    const t1 = await db.tag.create({ data: { title: 'A' } });
    const t2 = await db.tag.create({ data: { title: 'B' } });
    await db.contentTagAssignment.create({ data: { contentId: keep, tagId: t1.id } });
    await db.contentTagAssignment.create({ data: { contentId: drop, tagId: t2.id } });

    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt: { tags: 'union' } });
    const tags = await db.contentTagAssignment.findMany({ where: { contentId: keep } });
    expect(tags.map((t) => t.tagId).sort()).toEqual([t1.id, t2.id].sort());
  });

  it('しおりと価格記録は必ず残す側へ移す', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    await db.contentBookmark.create({
      data: { contentId: drop, userId: TEST_USER_ID, fileIndex: 0, positionStart: 1 }
    });
    await db.priceRecord.create({
      data: { contentId: drop, priceType: 'paid', price: 880, currency: 'JPY' }
    });

    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt: {} });
    expect(await db.contentBookmark.count({ where: { contentId: keep } })).toBe(1);
    // 支出統計を壊さないため価格記録は必ず引き継ぐ
    expect(await db.priceRecord.count({ where: { contentId: keep } })).toBe(1);
  });

  it('視聴履歴の作品軸を付け替える（統計が 2 行に割れないように）', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    await db.viewSession.create({
      data: {
        contentId: drop,
        rootContentId: drop,
        userId: TEST_USER_ID,
        contentTypeId: 'manga',
        unitKind: 'page',
        startedAt: new Date(),
        endedAt: new Date(),
        activeMs: 1000,
        titleSnapshot: 'd'
      }
    });

    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt: {} });
    const sessions = await db.viewSession.findMany();
    expect(sessions).toHaveLength(1);
    // contentId は SetNull FK なので削除前に付け替える必要がある
    expect(sessions[0].contentId).toBe(keep);
    // rootContentId は FK が無いので手で付け替えないと残る
    expect(sessions[0].rootContentId).toBe(keep);
  });

  it('進捗の衝突は読み進んでいる方を残す', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    await db.contentProgress.create({
      data: { contentId: keep, userId: TEST_USER_ID, fileIndex: 0, position: 10 }
    });
    await db.contentProgress.create({
      data: { contentId: drop, userId: TEST_USER_ID, fileIndex: 0, position: 80, isFinished: true }
    });

    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt: {} });
    const rows = await db.contentProgress.findMany({ where: { contentId: keep } });
    expect(rows).toHaveLength(1);
    expect(rows[0].position).toBe(80);
    expect(rows[0].isFinished).toBe(true);
  });

  it('同じタグが両方にあっても衝突しない', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    const t = await db.tag.create({ data: { title: 'X' } });
    await db.contentTagAssignment.create({ data: { contentId: keep, tagId: t.id } });
    await db.contentTagAssignment.create({ data: { contentId: drop, tagId: t.id } });

    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt: { tags: 'union' } });
    expect(await db.contentTagAssignment.count({ where: { contentId: keep } })).toBe(1);
  });

  it('通らない組み合わせは何も変えずに投げる', async () => {
    const a = await makeWork('a');
    await expect(
      applyMerge(db, dataDir, { keepId: a, dropId: a, adopt: {} })
    ).rejects.toMatchObject({ status: 409 });
    expect(await db.content.count({ where: { id: a } })).toBe(1);
  });
});

describe('applyMerge - 作品IDの複合 unique との兼ね合い', () => {
  // Content の @@unique([platformId, externalId]) を足したときに壊れた組み合わせ。
  // 「同じプラットフォームの重複を、作品IDは消える側を採用してまとめる」は
  // この機能の主用途そのものなので、回帰したら実用上いちばん痛い。
  it('同じプラットフォームの重複を「作品IDは消える側」でまとめられる', async () => {
    const keep = await makeWork('k', { platformId, externalId: null });
    const drop = await makeWork('d', { platformId, externalId: 'RJ-DUP' });

    const res = await applyMerge(db, dataDir, {
      keepId: keep,
      dropId: drop,
      adopt: { externalId: 'drop' }
    });

    expect(res).toBeDefined();
    const rows = await db.content.findMany({ select: { id: true, externalId: true } });
    expect(rows).toEqual([{ id: keep, externalId: 'RJ-DUP' }]);
  });

  it('両方が作品IDを持つ場合も、消える側の値を残す側へ移せる', async () => {
    const keep = await makeWork('k', { platformId, externalId: 'RJ-KEEP' });
    const drop = await makeWork('d', { platformId, externalId: 'RJ-DROP' });

    await applyMerge(db, dataDir, {
      keepId: keep,
      dropId: drop,
      adopt: { externalId: 'drop' }
    });

    const row = await db.content.findUniqueOrThrow({ where: { id: keep } });
    expect(row.externalId).toBe('RJ-DROP');
    expect(await db.content.count()).toBe(1);
  });

  it('作品IDを残す側のままにする指定では、消える側の値は移らない', async () => {
    const keep = await makeWork('k', { platformId, externalId: 'RJ-KEEP' });
    const drop = await makeWork('d', { platformId, externalId: 'RJ-DROP' });

    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt: {} });

    const row = await db.content.findUniqueOrThrow({ where: { id: keep } });
    expect(row.externalId).toBe('RJ-KEEP');
  });
});
