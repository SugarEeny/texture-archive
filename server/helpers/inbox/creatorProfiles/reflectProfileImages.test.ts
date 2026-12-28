// @vitest-environment node
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import { createTestDb } from '../../../test/createTestApp';
import { writeImageImport } from '../../../test/writeImageImport';
import { saveProfileImage } from './profileImageStore';
import { reflectProfileImage } from './reflectProfileImages';

// creator を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test202.db');

let dataDir: string;
let creatorId = 0;

const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');
const png = (w: number, h: number, r = 200) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r, g: 0, b: 0 } } })
    .png()
    .toBuffer();

/** 受け皿に画像を保存して、そのパスを返す */
async function stage(slot: 'icon' | 'cover', bytes: Buffer): Promise<string> {
  const r = await saveProfileImage(dataDir, 1, 'ext1', slot, { bytes, format: 'png' });
  return r.path;
}

async function cleanDb() {
  await db.creator.deleteMany();
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-reflect-profile-'));
  await cleanDb();
  creatorId = (await db.creator.create({ data: { name: '作者' } })).id;
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});
afterAll(async () => {
  await cleanDb();
  await db.$disconnect();
});

describe('reflectProfileImage', () => {
  it('アイコンが空なら埋まり、既定では 512 を超えても無加工で保存される', async () => {
    const p = await stage('icon', await png(2000, 500));
    const r = await reflectProfileImage(db, dataDir, {
      slot: 'icon',
      profileImagePath: p,
      rememberedHash: null,
      creatorId
    });
    expect(r.status).toBe('written');
    const c = await db.creator.findUniqueOrThrow({ where: { id: creatorId } });
    expect(c.iconPath).toMatch(new RegExp(`^creators/${creatorId}/icon-[0-9a-f]{12}\\.png$`));
    const meta = await sharp(path.join(dataDir, c.iconPath!)).metadata();
    expect(Math.max(meta.width!, meta.height!)).toBe(2000);
    expect(r.nextHash).toBe(sha(fs.readFileSync(path.join(dataDir, p))));
  });

  it('縮小を有効にするとアイコンは長辺 512 に縮小される', async () => {
    await writeImageImport(dataDir, { resize: { enabled: true, maxSize: 512 } }, 'icon');
    const p = await stage('icon', await png(2000, 500));
    await reflectProfileImage(db, dataDir, {
      slot: 'icon',
      profileImagePath: p,
      rememberedHash: null,
      creatorId
    });
    const c = await db.creator.findUniqueOrThrow({ where: { id: creatorId } });
    const meta = await sharp(path.join(dataDir, c.iconPath!)).metadata();
    expect(Math.max(meta.width!, meta.height!)).toBe(512);
  });

  it('カバーが空なら埋まり、既定では 1600 を超えても無加工、縮小を有効にすると 1600 になる', async () => {
    const p = await stage('cover', await png(3200, 800));
    const r = await reflectProfileImage(db, dataDir, {
      slot: 'cover',
      profileImagePath: p,
      rememberedHash: null,
      creatorId
    });
    expect(r.status).toBe('written');
    const c = await db.creator.findUniqueOrThrow({ where: { id: creatorId } });
    expect(c.coverPath).toMatch(new RegExp(`^creator-covers/${creatorId}/banner-`));
    const meta = await sharp(path.join(dataDir, c.coverPath!)).metadata();
    expect(meta.width).toBe(3200);
    expect(c.iconPath).toBeNull();
  });

  it('縮小を有効にするとカバーは長辺 1600 に縮小される', async () => {
    await writeImageImport(dataDir, { resize: { enabled: true, maxSize: 1600 } }, 'banner');
    const p = await stage('cover', await png(3200, 800));
    await reflectProfileImage(db, dataDir, {
      slot: 'cover',
      profileImagePath: p,
      rememberedHash: null,
      creatorId
    });
    const c = await db.creator.findUniqueOrThrow({ where: { id: creatorId } });
    const meta = await sharp(path.join(dataDir, c.coverPath!)).metadata();
    expect(meta.width).toBe(1600);
  });

  it('既にアイコンがあれば kept で触らず、nextHash は remembered のまま', async () => {
    await db.creator.update({
      where: { id: creatorId },
      data: { iconPath: 'creators/x/icon-human.png' }
    });
    const p = await stage('icon', await png(100, 100));
    const r = await reflectProfileImage(db, dataDir, {
      slot: 'icon',
      profileImagePath: p,
      rememberedHash: 'old-hash',
      creatorId
    });
    expect(r).toEqual({ status: 'kept', nextHash: 'old-hash' });
    const c = await db.creator.findUniqueOrThrow({ where: { id: creatorId } });
    expect(c.iconPath).toBe('creators/x/icon-human.png');
    expect(fs.existsSync(path.join(dataDir, 'creators'))).toBe(false);
  });

  it('remembered と同じ画像なら、空でも kept（埋め直さない）', async () => {
    const bytes = await png(100, 100);
    const p = await stage('icon', bytes);
    const r = await reflectProfileImage(db, dataDir, {
      slot: 'icon',
      profileImagePath: p,
      rememberedHash: sha(bytes),
      creatorId
    });
    expect(r).toEqual({ status: 'kept', nextHash: sha(bytes) });
    expect((await db.creator.findUniqueOrThrow({ where: { id: creatorId } })).iconPath).toBeNull();
  });

  it('違う画像（サイトの絵が変わった）なら、空なら埋める', async () => {
    const oldBytes = await png(100, 100, 10);
    const newBytes = await png(100, 100, 250);
    const p = await stage('icon', newBytes);
    const r = await reflectProfileImage(db, dataDir, {
      slot: 'icon',
      profileImagePath: p,
      rememberedHash: sha(oldBytes),
      creatorId
    });
    expect(r.status).toBe('written');
    expect(r.nextHash).toBe(sha(newBytes));
  });

  it('受け皿の画像が無ければ none（パスが null / ファイルが無い）', async () => {
    const a = await reflectProfileImage(db, dataDir, {
      slot: 'icon',
      profileImagePath: null,
      rememberedHash: 'h',
      creatorId
    });
    expect(a).toEqual({ status: 'none', nextHash: 'h' });
    const b = await reflectProfileImage(db, dataDir, {
      slot: 'cover',
      profileImagePath: '.inbox/creator-profiles/x/cover-none.png',
      rememberedHash: null,
      creatorId
    });
    expect(b).toEqual({ status: 'none', nextHash: null });
  });

  it('updateMany が 0 件（書く直前にクリエイターが消えた）なら、書いたファイルが残らない', async () => {
    const p = await stage('icon', await png(100, 100));
    await db.creator.delete({ where: { id: creatorId } });
    // 事前の findUnique だけ「空のクリエイターがいる」ふりをして、競合の窓を作る
    const racy = {
      creator: {
        findUnique: async (args: { where: { id: number } }) =>
          (await db.creator.findUnique(args)) ?? { iconPath: null, coverPath: null },
        updateMany: db.creator.updateMany.bind(db.creator)
      }
    } as unknown as Parameters<typeof reflectProfileImage>[0];
    const r = await reflectProfileImage(racy, dataDir, {
      slot: 'icon',
      profileImagePath: p,
      rememberedHash: null,
      creatorId
    });
    expect(r.status).toBe('kept');
    const dir = path.join(dataDir, 'creators', String(creatorId));
    expect(fs.existsSync(dir) ? fs.readdirSync(dir) : []).toEqual([]);
  });

  it('書けない（保存先の mkdir が失敗）なら failed で throw せず、列も変えない', async () => {
    const p = await stage('icon', await png(100, 100));
    // creators を通常ファイルにして mkdir を失敗させる
    fs.writeFileSync(path.join(dataDir, 'creators'), 'x');
    const r = await reflectProfileImage(db, dataDir, {
      slot: 'icon',
      profileImagePath: p,
      rememberedHash: 'h',
      creatorId
    });
    expect(r).toEqual({ status: 'failed', nextHash: 'h' });
    expect((await db.creator.findUniqueOrThrow({ where: { id: creatorId } })).iconPath).toBeNull();
  });

  it('埋めた後、Creator のディレクトリに古いアイコンが残らない', async () => {
    const dir = path.join(dataDir, 'creators', String(creatorId));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'icon-oldoldoldold.png'), 'old');
    const p = await stage('icon', await png(100, 100));
    const r = await reflectProfileImage(db, dataDir, {
      slot: 'icon',
      profileImagePath: p,
      rememberedHash: null,
      creatorId
    });
    expect(r.status).toBe('written');
    const files = fs.readdirSync(dir);
    expect(files).toHaveLength(1);
    expect(files[0]).not.toBe('icon-oldoldoldold.png');
  });
});
