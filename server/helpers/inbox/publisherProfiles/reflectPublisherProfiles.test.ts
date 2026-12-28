// @vitest-environment node
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createTestDb } from '../../../test/createTestApp';
import { savePublisherProfileImage } from './publisherProfileStore';
import {
  reflectPublisherProfileRow,
  reflectProfilesForPublisher
} from './reflectPublisherProfiles';

// platform / publisher / 受け皿を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test215.db');

let dataDir: string;
let platformId = 0;
let platform2Id = 0;
let publisherId = 0;

const png = (r: number) =>
  sharp({ create: { width: 64, height: 64, channels: 3, background: { r, g: 0, b: 0 } } })
    .png()
    .toBuffer();

async function cleanDb() {
  await db.collectedPublisherProfile.deleteMany();
  await db.collectedSitePublisher.deleteMany();
  await db.publisher.deleteMany();
  await db.platform.deleteMany();
}

async function profile(
  pid: number,
  ext: string,
  over: { icon?: Buffer; nameReading?: string | null } = {}
) {
  const iconPath = over.icon
    ? (
        await savePublisherProfileImage(dataDir, pid, ext, 'icon', {
          bytes: over.icon,
          format: 'png'
        })
      ).path
    : null;
  return db.collectedPublisherProfile.create({
    data: {
      platformId: pid,
      publisherExternalId: ext,
      name: 'サークル',
      nameReading: over.nameReading ?? null,
      iconPath,
      lastSeenAt: new Date()
    }
  });
}

const reload = (id: number) => db.collectedPublisherProfile.findUniqueOrThrow({ where: { id } });
const publisher = (id = publisherId) => db.publisher.findUniqueOrThrow({ where: { id } });

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-reflect-publisher-'));
  await cleanDb();
  platformId = (await db.platform.create({ data: { name: 'サイトA' } })).id;
  platform2Id = (await db.platform.create({ data: { name: 'サイトB' } })).id;
  publisherId = (await db.publisher.create({ data: { name: 'サークル' } })).id;
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});
afterAll(async () => {
  await cleanDb();
  await db.$disconnect();
});

describe('reflectPublisherProfileRow: アイコン', () => {
  it('空なら書き、publishers のアイコン置き場へ入り、印が受け皿に残る', async () => {
    const row = await profile(platformId, 'p1', { icon: await png(10) });
    const r = await reflectPublisherProfileRow(db, dataDir, row, publisherId);
    expect(r.icon.status).toBe('written');
    const iconPath = (await publisher()).iconPath!;
    expect(iconPath.startsWith(`publishers/${publisherId}/`)).toBe(true);
    expect(fs.existsSync(path.join(dataDir, iconPath))).toBe(true);
    const after = await reload(row.id);
    expect(after.reflectedPublisherId).toBe(publisherId);
    expect(after.reflectedIconHash).toBe(r.icon.nextHash);
    expect(after.reflectedIconHash).not.toBeNull();
  });

  it('既にアイコンがあれば kept で上書きしない', async () => {
    await db.publisher.update({
      where: { id: publisherId },
      data: { iconPath: 'publishers/x/a.png' }
    });
    const row = await profile(platformId, 'p1', { icon: await png(10) });
    const r = await reflectPublisherProfileRow(db, dataDir, row, publisherId);
    expect(r.icon.status).toBe('kept');
    expect((await publisher()).iconPath).toBe('publishers/x/a.png');
  });

  it('同じ画像なら、人が消しても埋め直さない', async () => {
    const row = await profile(platformId, 'p1', { icon: await png(10) });
    await reflectPublisherProfileRow(db, dataDir, row, publisherId);
    await db.publisher.update({ where: { id: publisherId }, data: { iconPath: null } });
    const r = await reflectPublisherProfileRow(db, dataDir, await reload(row.id), publisherId);
    expect(r.icon.status).toBe('kept');
    expect((await publisher()).iconPath).toBeNull();
  });

  it('画像が変われば、空のとき書く', async () => {
    const row = await profile(platformId, 'p1', { icon: await png(10) });
    await reflectPublisherProfileRow(db, dataDir, row, publisherId);
    await db.publisher.update({ where: { id: publisherId }, data: { iconPath: null } });
    const changed = await savePublisherProfileImage(dataDir, platformId, 'p1', 'icon', {
      bytes: await png(200),
      format: 'png'
    });
    await db.collectedPublisherProfile.update({
      where: { id: row.id },
      data: { iconPath: changed.path }
    });
    const r = await reflectPublisherProfileRow(db, dataDir, await reload(row.id), publisherId);
    expect(r.icon.status).toBe('written');
    expect((await publisher()).iconPath).not.toBeNull();
    expect((await reload(row.id)).reflectedIconHash).toBe(changed.sha256);
  });

  it('画像が無ければ none', async () => {
    const row = await profile(platformId, 'p1');
    const r = await reflectPublisherProfileRow(db, dataDir, row, publisherId);
    expect(r.icon.status).toBe('none');
  });

  it('反映先が付け替わったら、覚えた画像の印を無視して埋める', async () => {
    const other = await db.publisher.create({ data: { name: '別サークル' } });
    const row = await profile(platformId, 'p1', { icon: await png(10) });
    await reflectPublisherProfileRow(db, dataDir, row, publisherId);
    const r = await reflectPublisherProfileRow(db, dataDir, await reload(row.id), other.id);
    expect(r.icon.status).toBe('written');
    expect((await publisher(other.id)).iconPath).not.toBeNull();
    expect((await reload(row.id)).reflectedPublisherId).toBe(other.id);
  });

  it('壊れた画像でも throw せず failed か none を返し、受け皿の印は書かれる', async () => {
    const row = await profile(platformId, 'p1', { icon: Buffer.from('not an image') });
    const r = await reflectPublisherProfileRow(db, dataDir, row, publisherId);
    expect(['failed', 'none']).toContain(r.icon.status);
    expect((await reload(row.id)).reflectedPublisherId).toBe(publisherId);
  });
});

describe('reflectPublisherProfileRow: 読み', () => {
  it('空なら書き、印が受け皿に残る', async () => {
    const row = await profile(platformId, 'p1', { nameReading: 'さーくる' });
    const r = await reflectPublisherProfileRow(db, dataDir, row, publisherId);
    expect(r.nameReading.status).toBe('written');
    expect((await publisher()).nameReading).toBe('さーくる');
    expect((await reload(row.id)).reflectedNameReading).toBe('さーくる');
  });

  it('空文字の読みも空として埋める', async () => {
    await db.publisher.update({ where: { id: publisherId }, data: { nameReading: '' } });
    const row = await profile(platformId, 'p1', { nameReading: 'さーくる' });
    const r = await reflectPublisherProfileRow(db, dataDir, row, publisherId);
    expect(r.nameReading.status).toBe('written');
  });

  it('既にあれば kept で上書きしない', async () => {
    await db.publisher.update({ where: { id: publisherId }, data: { nameReading: '人の入力' } });
    const row = await profile(platformId, 'p1', { nameReading: 'さーくる' });
    const r = await reflectPublisherProfileRow(db, dataDir, row, publisherId);
    expect(r.nameReading.status).toBe('kept');
    expect((await publisher()).nameReading).toBe('人の入力');
  });

  it('同じ値なら、人が消しても埋め直さない', async () => {
    const row = await profile(platformId, 'p1', { nameReading: 'さーくる' });
    await reflectPublisherProfileRow(db, dataDir, row, publisherId);
    await db.publisher.update({ where: { id: publisherId }, data: { nameReading: null } });
    const r = await reflectPublisherProfileRow(db, dataDir, await reload(row.id), publisherId);
    expect(r.nameReading.status).toBe('kept');
    expect((await publisher()).nameReading).toBeNull();
  });

  it('値が変われば、空のとき書く', async () => {
    const row = await profile(platformId, 'p1', { nameReading: 'さーくる' });
    await reflectPublisherProfileRow(db, dataDir, row, publisherId);
    await db.publisher.update({ where: { id: publisherId }, data: { nameReading: null } });
    await db.collectedPublisherProfile.update({
      where: { id: row.id },
      data: { nameReading: 'サークル' }
    });
    const r = await reflectPublisherProfileRow(db, dataDir, await reload(row.id), publisherId);
    expect(r.nameReading.status).toBe('written');
    expect((await publisher()).nameReading).toBe('サークル');
    expect((await reload(row.id)).reflectedNameReading).toBe('サークル');
  });

  it('受け皿に読みが無ければ none', async () => {
    const row = await profile(platformId, 'p1');
    const r = await reflectPublisherProfileRow(db, dataDir, row, publisherId);
    expect(r.nameReading.status).toBe('none');
  });

  it('反映先が付け替わったら、覚えた読みを無視して埋める', async () => {
    const other = await db.publisher.create({ data: { name: '別サークル' } });
    const row = await profile(platformId, 'p1', { nameReading: 'さーくる' });
    await reflectPublisherProfileRow(db, dataDir, row, publisherId);
    const r = await reflectPublisherProfileRow(db, dataDir, await reload(row.id), other.id);
    expect(r.nameReading.status).toBe('written');
    expect((await publisher(other.id)).nameReading).toBe('さーくる');
  });
});

describe('reflectProfilesForPublisher', () => {
  it('2 サイトから同じ Publisher に結ばれたら、id の小さい受け皿が勝つ', async () => {
    const first = await profile(platformId, 'p1', { icon: await png(10), nameReading: 'いち' });
    const second = await profile(platform2Id, 'p9', { icon: await png(250), nameReading: 'に' });
    await db.collectedSitePublisher.create({
      data: { platformId: platform2Id, publisherExternalId: 'p9', publisherId }
    });
    await db.collectedSitePublisher.create({
      data: { platformId, publisherExternalId: 'p1', publisherId }
    });
    const results = await reflectProfilesForPublisher(db, dataDir, publisherId);
    expect(results.map((r) => [r.icon.status, r.nameReading.status])).toEqual([
      ['written', 'written'],
      ['kept', 'kept']
    ]);
    expect((await publisher()).nameReading).toBe('いち');
    const stored = fs.readFileSync(path.join(dataDir, (await publisher()).iconPath!));
    const firstBytes = fs.readFileSync(path.join(dataDir, (await reload(first.id)).iconPath!));
    expect(stored.equals(firstBytes)).toBe(true);
    expect((await reload(second.id)).reflectedPublisherId).toBe(publisherId);
  });

  it('結ばれた対応・受け皿が無ければ空配列', async () => {
    expect(await reflectProfilesForPublisher(db, dataDir, publisherId)).toEqual([]);
    await db.collectedSitePublisher.create({
      data: { platformId, publisherExternalId: 'nope', publisherId }
    });
    expect(await reflectProfilesForPublisher(db, dataDir, publisherId)).toEqual([]);
  });

  it('別の Publisher に結ばれた受け皿は反映しない', async () => {
    const other = await db.publisher.create({ data: { name: '別サークル' } });
    await profile(platformId, 'p1', { nameReading: 'さーくる' });
    await db.collectedSitePublisher.create({
      data: { platformId, publisherExternalId: 'p1', publisherId: other.id }
    });
    expect(await reflectProfilesForPublisher(db, dataDir, publisherId)).toEqual([]);
    expect((await publisher()).nameReading).toBeNull();
  });

  it('DB が失敗しても throw しない', async () => {
    const broken = {
      collectedSitePublisher: {
        findMany: () => Promise.reject(new Error('boom'))
      }
    } as unknown as Parameters<typeof reflectProfilesForPublisher>[0];
    expect(await reflectProfilesForPublisher(broken, dataDir, publisherId)).toEqual([]);
  });
});
