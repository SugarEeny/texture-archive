// @vitest-environment node
/**
 * 取り込みのプロフィール・プランの画像（受け皿）の孤児の下見・削除（実 DB + 実ディレクトリ）。
 *
 * 行を作る・消すため専用 numbered DB（test223）を使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../../test/createTestApp';
import {
  isOrphanInboxImage,
  listInboxProfileImageOrphans,
  cleanupInboxProfileImageOrphans
} from './inboxProfileImageOrphans';
import { INBOX_THUMBNAIL_ORPHAN_GRACE_MS } from './inboxThumbnailOrphans';

const db = createTestDb('test223.db');
const NOW = Date.parse('2026-10-25T12:00:00.000Z');
const OLD = INBOX_THUMBNAIL_ORPHAN_GRACE_MS * 2;
const KEY_A = 'a'.repeat(32);
const KEY_B = 'b'.repeat(32);

let dataDir: string;
let platformId = 0;

/** root/key/name に 1 バイトのファイルを置き、mtime を NOW - ageMs にする。data 相対パスを返す */
async function place(root: string, key: string, name: string, ageMs = OLD): Promise<string> {
  const dir = path.join(dataDir, ...root.split('/'), key);
  await fs.promises.mkdir(dir, { recursive: true });
  const abs = path.join(dir, name);
  await fs.promises.writeFile(abs, 'x');
  const t = (NOW - ageMs) / 1000;
  await fs.promises.utimes(abs, t, t);
  return `${root}/${key}/${name}`;
}

function exists(rel: string): boolean {
  return fs.existsSync(path.join(dataDir, ...rel.split('/')));
}

const base = () => ({ lastSeenAt: new Date(NOW) });

async function refCreatorProfile(iconPath: string | null, coverPath: string | null, ext = 'c1') {
  await db.collectedCreatorProfile.create({
    data: { platformId, creatorExternalId: ext, name: 'n', iconPath, coverPath, ...base() }
  });
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-profile-orphans-'));
  await db.platform.deleteMany({ where: { name: { startsWith: 'PIO-' } } });
  const platform = await db.platform.create({ data: { name: 'PIO-プロフィール孤児' } });
  platformId = platform.id;
});

afterAll(async () => {
  await db.platform.deleteMany({ where: { name: { startsWith: 'PIO-' } } });
  await db.$disconnect();
});

describe('isOrphanInboxImage', () => {
  const referenced = new Set(['.inbox/plans/k/f.png']);
  it('参照されていれば古くても孤児ではない', () => {
    expect(
      isOrphanInboxImage({ relPath: '.inbox/plans/k/f.png', referenced, mtimeMs: 0, now: NOW })
    ).toBe(false);
  });
  it('猶予内なら未参照でも孤児ではない', () => {
    expect(isOrphanInboxImage({ relPath: 'x', referenced, mtimeMs: NOW - 1000, now: NOW })).toBe(
      false
    );
  });
  it('未参照で古ければ孤児', () => {
    expect(isOrphanInboxImage({ relPath: 'x', referenced, mtimeMs: NOW - OLD, now: NOW })).toBe(
      true
    );
  });
  it('猶予ちょうどなら孤児', () => {
    expect(
      isOrphanInboxImage({
        relPath: 'x',
        referenced,
        mtimeMs: NOW - INBOX_THUMBNAIL_ORPHAN_GRACE_MS,
        now: NOW
      })
    ).toBe(true);
  });
});

describe('listInboxProfileImageOrphans', () => {
  it('置き場が無ければ空', async () => {
    expect(await listInboxProfileImageOrphans(dataDir, db, NOW)).toEqual({ items: [], bytes: 0 });
  });

  it('3 つの置き場とも、行の無いディレクトリのファイルを拾う', async () => {
    const a = await place('.inbox/creator-profiles', KEY_A, 'icon-aaa.png');
    const b = await place('.inbox/publisher-profiles', KEY_A, 'icon-bbb.png');
    const c = await place('.inbox/plans', KEY_A, 'p-ccc.png');
    const r = await listInboxProfileImageOrphans(dataDir, db, NOW);
    expect(r.items.map((i) => i.relPath).sort()).toEqual([a, b, c].sort());
  });

  it('icon / cover / plan の参照中は残す', async () => {
    const icon = await place('.inbox/creator-profiles', KEY_A, 'icon-1.png');
    const cover = await place('.inbox/creator-profiles', KEY_A, 'cover-1.png');
    const pub = await place('.inbox/publisher-profiles', KEY_A, 'icon-1.png');
    const plan = await place('.inbox/plans', KEY_A, 'p-1.png');
    await refCreatorProfile(icon, cover);
    await db.collectedPublisherProfile.create({
      data: { platformId, publisherExternalId: 'p1', name: 'n', iconPath: pub, ...base() }
    });
    await db.collectedPlan.create({
      data: {
        platformId,
        creatorExternalId: 'c1',
        creatorName: 'n',
        planExternalId: 'pl1',
        name: 'n',
        fee: 100,
        currency: 'JPY',
        position: 0,
        imagePath: plan,
        goneAt: new Date(NOW),
        ...base()
      }
    });
    expect((await listInboxProfileImageOrphans(dataDir, db, NOW)).items).toEqual([]);
  });

  it('差し替えで古くなったファイルを拾う', async () => {
    const oldIcon = await place('.inbox/creator-profiles', KEY_A, 'icon-old.png');
    const newIcon = await place('.inbox/creator-profiles', KEY_A, 'icon-new.png');
    await refCreatorProfile(newIcon, null);
    const r = await listInboxProfileImageOrphans(dataDir, db, NOW);
    expect(r.items.map((i) => i.relPath)).toEqual([oldIcon]);
  });

  it('猶予内のファイルは残す', async () => {
    await place('.inbox/plans', KEY_A, 'p-new.png', 1000);
    expect((await listInboxProfileImageOrphans(dataDir, db, NOW)).items).toEqual([]);
  });

  it('32 桁 16 進でないディレクトリと root 直下のファイルには触らない', async () => {
    await place('.inbox/plans', 'not-a-key', 'p-1.png');
    await place('.inbox/plans', 'A'.repeat(32), 'p-1.png');
    await fs.promises.writeFile(path.join(dataDir, '.inbox', 'plans', 'stray.png'), 'x');
    // キーのディレクトリの中のサブディレクトリも見ない
    await fs.promises.mkdir(path.join(dataDir, '.inbox', 'plans', KEY_A, 'sub'), {
      recursive: true
    });
    expect((await listInboxProfileImageOrphans(dataDir, db, NOW)).items).toEqual([]);
  });

  it('bytes は孤児の合計', async () => {
    await place('.inbox/plans', KEY_A, 'p-1.png');
    await place('.inbox/plans', KEY_B, 'p-2.png');
    const r = await listInboxProfileImageOrphans(dataDir, db, NOW);
    expect(r.items).toHaveLength(2);
    expect(r.bytes).toBe(2);
  });
});

describe('cleanupInboxProfileImageOrphans', () => {
  it('孤児を消し、空になったキーのディレクトリも消す', async () => {
    const f = await place('.inbox/plans', KEY_A, 'p-1.png');
    const r = await cleanupInboxProfileImageOrphans(dataDir, db, NOW);
    expect(r).toEqual({ deletedCount: 1, deletedBytes: 1 });
    expect(exists(f)).toBe(false);
    expect(exists(`.inbox/plans/${KEY_A}`)).toBe(false);
  });

  it('参照中のファイルが残るディレクトリは残す', async () => {
    const keep = await place('.inbox/creator-profiles', KEY_A, 'icon-keep.png');
    const gone = await place('.inbox/creator-profiles', KEY_A, 'icon-gone.png');
    await refCreatorProfile(keep, null);
    const r = await cleanupInboxProfileImageOrphans(dataDir, db, NOW);
    expect(r.deletedCount).toBe(1);
    expect(exists(keep)).toBe(true);
    expect(exists(gone)).toBe(false);
  });

  it('下見の後に DB が参照し始めたファイルは消さない', async () => {
    const f = await place('.inbox/creator-profiles', KEY_A, 'icon-1.png');
    expect((await listInboxProfileImageOrphans(dataDir, db, NOW)).items).toHaveLength(1);
    await refCreatorProfile(f, null);
    const r = await cleanupInboxProfileImageOrphans(dataDir, db, NOW);
    expect(r).toEqual({ deletedCount: 0, deletedBytes: 0 });
    expect(exists(f)).toBe(true);
  });
});
