// @vitest-environment node
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createTestDb } from '../../../test/createTestApp';
import { saveProfileImage } from './profileImageStore';
import {
  reflectProfileAdult,
  reflectProfileRow,
  reflectProfilesForCreator
} from './reflectCreatorProfiles';

// platform / creator / 受け皿を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test203.db');

let dataDir: string;
let platformId = 0;
let platform2Id = 0;
let creatorId = 0;

const A = 'https://a.example/';
const B = 'https://b.example/';
const C = 'https://c.example/';

const png = (r: number) =>
  sharp({ create: { width: 64, height: 64, channels: 3, background: { r, g: 0, b: 0 } } })
    .png()
    .toBuffer();

async function cleanDb() {
  await db.collectedCreatorProfile.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
}

async function profile(
  pid: number,
  ext: string,
  over: { links?: string[] | null; icon?: Buffer; adult?: boolean | null } = {}
) {
  const iconPath = over.icon
    ? (await saveProfileImage(dataDir, pid, ext, 'icon', { bytes: over.icon, format: 'png' })).path
    : null;
  const links = over.links === undefined ? [A, B] : over.links;
  return db.collectedCreatorProfile.create({
    data: {
      platformId: pid,
      creatorExternalId: ext,
      name: '作者',
      links: links === null ? null : JSON.stringify(links),
      iconPath,
      adult: over.adult ?? null,
      lastSeenAt: new Date()
    }
  });
}

const reload = (id: number) => db.collectedCreatorProfile.findUniqueOrThrow({ where: { id } });
const linksOf = async (id: number) =>
  (await db.creatorLink.findMany({ where: { creatorId: id }, orderBy: { sortOrder: 'asc' } })).map(
    (l) => l.url
  );

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-reflect-creator-'));
  await cleanDb();
  platformId = (await db.platform.create({ data: { name: 'サイトA' } })).id;
  platform2Id = (await db.platform.create({ data: { name: 'サイトB' } })).id;
  creatorId = (await db.creator.create({ data: { name: '作者' } })).id;
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});
afterAll(async () => {
  await cleanDb();
  await db.$disconnect();
});

describe('reflectProfileRow', () => {
  it('リンクが末尾に label=null・platformId=null で足され、印が受け皿に書かれる', async () => {
    await db.creatorLink.create({ data: { creatorId, url: C, sortOrder: 3 } });
    const row = await profile(platformId, 'c1', { icon: await png(10) });
    const r = await reflectProfileRow(db, dataDir, row, creatorId);
    expect(r.links).toEqual({ added: 2, skipped: 0, failed: false });
    expect(r.icon.status).toBe('written');
    const links = await db.creatorLink.findMany({
      where: { creatorId },
      orderBy: { sortOrder: 'asc' }
    });
    expect(links.map((l) => [l.url, l.sortOrder, l.label, l.platformId])).toEqual([
      [C, 3, null, null],
      [A, 4, null, null],
      [B, 5, null, null]
    ]);
    const after = await reload(row.id);
    expect(after.reflectedCreatorId).toBe(creatorId);
    expect(JSON.parse(after.reflectedLinks!)).toEqual([A, B]);
    expect(after.reflectedIconHash).toBe(r.icon.nextHash);
    expect(after.reflectedIconHash).not.toBeNull();
  });

  it('2 回目は、人が消したリンクを戻さず、既存のリンクも重複させない', async () => {
    const row = await profile(platformId, 'c1');
    await reflectProfileRow(db, dataDir, row, creatorId);
    await db.creatorLink.deleteMany({ where: { creatorId, url: A } });
    await db.collectedCreatorProfile.update({
      where: { id: row.id },
      data: { links: JSON.stringify([A, B, C]) }
    });
    const r = await reflectProfileRow(db, dataDir, await reload(row.id), creatorId);
    expect(r.links).toEqual({ added: 1, skipped: 2, failed: false });
    expect(await linksOf(creatorId)).toEqual([B, C]);
  });

  it('人がアイコンを消した後、同じ画像で再反映しても埋まらない', async () => {
    const row = await profile(platformId, 'c1', { icon: await png(10) });
    await reflectProfileRow(db, dataDir, row, creatorId);
    expect(
      (await db.creator.findUniqueOrThrow({ where: { id: creatorId } })).iconPath
    ).not.toBeNull();
    await db.creator.update({ where: { id: creatorId }, data: { iconPath: null } });
    const r = await reflectProfileRow(db, dataDir, await reload(row.id), creatorId);
    expect(r.icon.status).toBe('kept');
    expect((await db.creator.findUniqueOrThrow({ where: { id: creatorId } })).iconPath).toBeNull();
  });

  it('対応を別のクリエイターへ付け替えると、新しい方にリンクと画像が入る', async () => {
    const other = (await db.creator.create({ data: { name: '別' } })).id;
    const row = await profile(platformId, 'c1', { icon: await png(10) });
    await reflectProfileRow(db, dataDir, row, creatorId);
    const r = await reflectProfileRow(db, dataDir, await reload(row.id), other);
    expect(r.icon.status).toBe('written');
    expect(r.links.added).toBe(2);
    expect(await linksOf(other)).toEqual([A, B]);
    expect((await reload(row.id)).reflectedCreatorId).toBe(other);
  });

  it('links が null の行はリンクを足さない', async () => {
    const row = await profile(platformId, 'c1', { links: null });
    const r = await reflectProfileRow(db, dataDir, row, creatorId);
    expect(r.links).toEqual({ added: 0, skipped: 0, failed: false });
    expect(await linksOf(creatorId)).toEqual([]);
  });

  it('リンクのトランザクションが失敗しても throw せず failed: true、画像の印は残す', async () => {
    const row = await profile(platformId, 'c1', { icon: await png(10) });
    const broken = {
      creator: db.creator,
      creatorLink: db.creatorLink,
      collectedCreatorProfile: db.collectedCreatorProfile,
      collectedPayeeCreator: db.collectedPayeeCreator,
      $transaction: async () => {
        throw new Error('boom');
      }
    } as unknown as Parameters<typeof reflectProfileRow>[0];
    const r = await reflectProfileRow(broken, dataDir, row, creatorId);
    expect(r.links.failed).toBe(true);
    expect(r.icon.status).toBe('written');
    const after = await reload(row.id);
    expect(after.reflectedCreatorId).toBe(creatorId);
    expect(after.reflectedIconHash).toBe(r.icon.nextHash);
    expect(after.reflectedLinks).toBeNull();
    expect(await linksOf(creatorId)).toEqual([]);
  });
});

describe('reflectProfileAdult', () => {
  const adultOf = async () =>
    (await db.creator.findUniqueOrThrow({ where: { id: creatorId } })).adult;

  it('未設定のクリエイターには書く', async () => {
    expect(await reflectProfileAdult(db, true, creatorId)).toBe('written');
    expect(await adultOf()).toBe(true);
  });

  it('届いた値が false でも、未設定なら false を書く', async () => {
    expect(await reflectProfileAdult(db, false, creatorId)).toBe('written');
    expect(await adultOf()).toBe(false);
  });

  it.each([false, true])('既に %s の値があれば上書きしない', async (current) => {
    await db.creator.update({ where: { id: creatorId }, data: { adult: current } });
    expect(await reflectProfileAdult(db, !current, creatorId)).toBe('kept');
    expect(await adultOf()).toBe(current);
  });

  it('届いた値が null なら何もしない（none）', async () => {
    expect(await reflectProfileAdult(db, null, creatorId)).toBe('none');
    expect(await adultOf()).toBeNull();
  });

  it('人が未設定に戻せば、次の反映でまた埋まる（印を持たない）', async () => {
    await reflectProfileAdult(db, true, creatorId);
    await db.creator.update({ where: { id: creatorId }, data: { adult: null } });
    expect(await reflectProfileAdult(db, true, creatorId)).toBe('written');
  });

  it('DB エラーは握って failed を返す', async () => {
    const broken = { creator: { updateMany: () => Promise.reject(new Error('boom')) } };
    expect(await reflectProfileAdult(broken as unknown as typeof db, true, creatorId)).toBe(
      'failed'
    );
  });

  it('reflectProfileRow が行の adult を反映する', async () => {
    const row = await profile(platformId, 'c1', { adult: true });
    const r = await reflectProfileRow(db, dataDir, row, creatorId);
    expect(r.adult).toBe('written');
    expect(await adultOf()).toBe(true);
  });
});

describe('reflectProfilesForCreator', () => {
  it('成人向けは id 順で値が null でない最初の行が勝つ', async () => {
    await profile(platformId, 'c1', { adult: null, links: [] });
    await profile(platform2Id, 'c9', { adult: false, links: [] });
    await profile(platform2Id, 'c10', { adult: true, links: [] });
    await db.collectedPayeeCreator.createMany({
      data: [
        { platformId, payeeExternalId: 'c1', creatorId },
        { platformId: platform2Id, payeeExternalId: 'c9', creatorId }
      ]
    });
    const results = await reflectProfilesForCreator(db, dataDir, creatorId);
    expect(results.map((r) => r.adult)).toEqual(['none', 'written']);
    expect((await db.creator.findUniqueOrThrow({ where: { id: creatorId } })).adult).toBe(false);
  });

  it('支払先が 2 サイトに対応しているとき両方反映され、アイコンは id の小さい行の画像', async () => {
    const first = await profile(platformId, 'c1', { icon: await png(10), links: [A] });
    const second = await profile(platform2Id, 'c9', { icon: await png(250), links: [B] });
    await db.collectedPayeeCreator.createMany({
      data: [
        { platformId: platform2Id, payeeExternalId: 'c9', creatorId },
        { platformId, payeeExternalId: 'c1', creatorId }
      ]
    });
    // 無関係な行は触らない
    const other = (await db.creator.create({ data: { name: '他' } })).id;
    const unrelated = await profile(platformId, 'zzz', { links: [C] });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'zzz', creatorId: other }
    });

    const results = await reflectProfilesForCreator(db, dataDir, creatorId);
    expect(results).toHaveLength(2);
    expect(results[0].icon.status).toBe('written');
    expect(results[1].icon.status).toBe('kept');
    expect(await linksOf(creatorId)).toEqual([A, B]);
    const icon = (await db.creator.findUniqueOrThrow({ where: { id: creatorId } })).iconPath!;
    const firstBytes = fs.readFileSync(path.join(dataDir, (await reload(first.id)).iconPath!));
    const stored = fs.readFileSync(path.join(dataDir, icon));
    expect(stored.equals(firstBytes)).toBe(true);
    expect((await reload(second.id)).reflectedCreatorId).toBe(creatorId);
    expect((await reload(unrelated.id)).reflectedCreatorId).toBeNull();
  });

  it('対応する支払先が無ければ空配列', async () => {
    expect(await reflectProfilesForCreator(db, dataDir, creatorId)).toEqual([]);
  });
});
