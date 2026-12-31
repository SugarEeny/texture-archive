// @vitest-environment node
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createTestDb } from '../../../test/createTestApp';
import { HttpError } from '../../HttpError';
import type { CreatorProfileEnvelope } from './creatorProfilesSchema';
import { saveCreatorProfile } from './saveCreatorProfile';
import { MAX_COLLECTED_THUMBNAIL_BYTES, MAX_PROFILE_IMAGE_BYTES } from '../collectedThumbnail';

// platform / creator / 受け皿を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test204.db');

let dataDir: string;
let platformId = 0;

const png = async (r: number) =>
  (
    await sharp({ create: { width: 64, height: 64, channels: 3, background: { r, g: 0, b: 0 } } })
      .png()
      .toBuffer()
  ).toString('base64');

/** png の後ろに 0 を足して、ちょうど n バイトの「png として通る」画像にする（上限の境界用） */
const paddedPng = async (n: number) => {
  const head = Buffer.from(await png(10), 'base64');
  return Buffer.concat([head, Buffer.alloc(n - head.length)]).toString('base64');
};

const envelope = (
  over: Partial<CreatorProfileEnvelope['creator']> = {}
): CreatorProfileEnvelope => ({
  platform: 'サイトA',
  creator: { externalId: 'c1', name: '作者', ...over }
});

async function cleanDb() {
  await db.collectedCreatorProfile.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
}

const rows = () => db.collectedCreatorProfile.findMany();
const profileDir = () => path.join(dataDir, '.inbox', 'creator-profiles');
const filesUnder = (dir: string): string[] =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap((e) =>
          e.isDirectory() ? filesUnder(path.join(dir, e.name)) : [path.join(dir, e.name)]
        )
    : [];

async function expect400(p: Promise<unknown>, part?: string) {
  const err = await p.then(
    () => null,
    (e: unknown) => e
  );
  expect(err).toBeInstanceOf(HttpError);
  expect((err as HttpError).status).toBe(400);
  if (part) expect((err as HttpError).message).toContain(part);
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-save-creator-profile-'));
  await cleanDb();
  platformId = (await db.platform.create({ data: { name: 'サイトA' } })).id;
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});
afterAll(async () => {
  await cleanDb();
  await db.$disconnect();
});

describe('saveCreatorProfile: 同じ人の別のサイトのアカウント', () => {
  const stored = () =>
    db.collectedCreatorAccount.findMany({
      select: { platformName: true, externalId: true, basis: true },
      orderBy: { externalId: 'asc' }
    });
  const pix = { platform: 'サイトB', externalId: '100', basis: 'site' as const };

  it('届いたものを溜め、送り直しで置き換える。無いサイトを仮登録しない', async () => {
    await saveCreatorProfile(
      db,
      dataDir,
      envelope({ accounts: [pix, { ...pix, externalId: '200', basis: 'link' }] })
    );
    expect(await stored()).toEqual([
      { platformName: 'サイトB', externalId: '100', basis: 'site' },
      { platformName: 'サイトB', externalId: '200', basis: 'link' }
    ]);
    expect(await db.platform.count({ where: { name: 'サイトB' } })).toBe(0);

    const again = await saveCreatorProfile(db, dataDir, envelope({ accounts: [pix] }));
    expect(again.outcome).toBe('updated');
    expect(await stored()).toHaveLength(1);
    const same = await saveCreatorProfile(db, dataDir, envelope({ accounts: [pix] }));
    expect(same.outcome).toBe('unchanged');
  });

  it('相手の対応が分かっていれば、同じクリエイターへ反映する', async () => {
    const other = await db.platform.create({ data: { name: 'サイトB' } });
    const creator = await db.creator.create({ data: { name: 'みずたま' } });
    await db.collectedPayeeCreator.create({
      data: { platformId: other.id, payeeExternalId: '100', creatorId: creator.id }
    });
    const res = await saveCreatorProfile(
      db,
      dataDir,
      envelope({ accounts: [pix], links: ['https://example.com/mizu'] })
    );
    expect(res.creatorId).toBe(creator.id);
    expect(res.reflection?.links).toEqual({ added: 1, skipped: 0, failed: false });
    expect(await db.creatorLink.count({ where: { creatorId: creator.id } })).toBe(1);
  });
});

describe('saveCreatorProfile: 検証', () => {
  it('画像が不正（SVG・壊れた base64・10 MiB 超）なら 400 で何も作られない', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64');
    await expect400(saveCreatorProfile(db, dataDir, envelope({ icon: svg })), 'creator.icon');
    await expect400(saveCreatorProfile(db, dataDir, envelope({ icon: '!!!' })), 'creator.icon');
    await expect400(
      saveCreatorProfile(
        db,
        dataDir,
        envelope({ cover: await paddedPng(MAX_PROFILE_IMAGE_BYTES + 1) })
      ),
      'バイト以内'
    );
    expect(await rows()).toHaveLength(0);
    expect(filesUnder(profileDir())).toEqual([]);
  });

  it('作品サムネイルの上限（1 MiB）を超える画像も、10 MiB までならアイコン・カバーとも受ける', async () => {
    const big = await paddedPng(MAX_COLLECTED_THUMBNAIL_BYTES + 1);
    const res = await saveCreatorProfile(db, dataDir, envelope({ icon: big, cover: big }));
    expect(res.outcome).toBe('created');
    expect(filesUnder(profileDir())).toHaveLength(2);
  });

  it('2 枚目だけ不正でも、1 枚目の画像も行も作られない', async () => {
    await expect400(
      saveCreatorProfile(db, dataDir, envelope({ icon: await png(10), cover: '!!!' })),
      'creator.cover'
    );
    expect(await rows()).toHaveLength(0);
    expect(filesUnder(profileDir())).toEqual([]);
  });

  it('未登録の platform は仮登録（subscription）して受け、platformProvisional: true を返す', async () => {
    const r = await saveCreatorProfile(db, dataDir, { ...envelope(), platform: '無いサイト' });
    expect(r.outcome).toBe('created');
    expect(r.platformProvisional).toBe(true);
    const p = await db.platform.findUniqueOrThrow({ where: { name: '無いサイト' } });
    expect(p).toMatchObject({
      provisional: true,
      sourceName: '無いサイト',
      type: 'subscription'
    });
    expect(await rows()).toHaveLength(1);
  });

  it('platformType が送られれば、その種別で仮登録する', async () => {
    await saveCreatorProfile(db, dataDir, {
      ...envelope(),
      platform: '種別つきサイト',
      platformType: 'social_media'
    });
    const p = await db.platform.findUniqueOrThrow({ where: { name: '種別つきサイト' } });
    expect(p.type).toBe('social_media');
  });

  it('登録済みの platform なら platformProvisional のキーを出さない', async () => {
    expect(await saveCreatorProfile(db, dataDir, envelope())).not.toHaveProperty(
      'platformProvisional'
    );
  });
});

describe('saveCreatorProfile: 保存', () => {
  it('初回 created → 同じ内容で unchanged → 1 項目変えて updated', async () => {
    const e = envelope({ description: 'x', links: ['https://a.example/'], adult: false });
    expect((await saveCreatorProfile(db, dataDir, e)).outcome).toBe('created');
    const first = (await rows())[0];
    expect((await saveCreatorProfile(db, dataDir, e)).outcome).toBe('unchanged');
    expect((await rows())[0].lastSeenAt.getTime()).toBeGreaterThanOrEqual(
      first.lastSeenAt.getTime()
    );
    const r = await saveCreatorProfile(db, dataDir, envelope({ ...e.creator, category: 'illust' }));
    expect(r.outcome).toBe('updated');
    expect(await rows()).toHaveLength(1);
  });

  it('省略した項目は null に上書きされる', async () => {
    await saveCreatorProfile(
      db,
      dataDir,
      envelope({ description: 'x', links: ['https://a.example/'] })
    );
    await saveCreatorProfile(db, dataDir, envelope());
    const row = (await rows())[0];
    expect(row.description).toBeNull();
    expect(row.links).toBeNull();
  });

  it('icon を省いた再投函は前の画像のパスを残す', async () => {
    await saveCreatorProfile(db, dataDir, envelope({ icon: await png(10) }));
    const before = (await rows())[0].iconPath;
    expect(before).not.toBeNull();
    const r = await saveCreatorProfile(db, dataDir, envelope({ description: 'y' }));
    expect(r.outcome).toBe('updated');
    expect((await rows())[0].iconPath).toBe(before);
    expect(filesUnder(profileDir())).toHaveLength(1);
  });

  it('icon を差し替えると受け皿の古い画像ファイルが消える', async () => {
    await saveCreatorProfile(db, dataDir, envelope({ icon: await png(10), cover: await png(20) }));
    const before = (await rows())[0];
    await saveCreatorProfile(db, dataDir, envelope({ icon: await png(200), cover: await png(20) }));
    const after = (await rows())[0];
    expect(after.iconPath).not.toBe(before.iconPath);
    expect(fs.existsSync(path.join(dataDir, before.iconPath!))).toBe(false);
    expect(fs.existsSync(path.join(dataDir, after.iconPath!))).toBe(true);
    expect(after.coverPath).toBe(before.coverPath);
    expect(fs.existsSync(path.join(dataDir, after.coverPath!))).toBe(true);
  });
});

describe('saveCreatorProfile: 反映', () => {
  it('対応が無ければ creatorId: null / reflection: null で、行は保存される', async () => {
    const r = await saveCreatorProfile(db, dataDir, envelope({ links: ['https://a.example/'] }));
    expect(r).toMatchObject({ outcome: 'created', creatorId: null, reflection: null });
    expect(await rows()).toHaveLength(1);
  });

  async function mapCreator() {
    const creator = await db.creator.create({ data: { name: '作者' } });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'c1', creatorId: creator.id }
    });
    return creator.id;
  }

  it('対応があれば Creator の空のアイコン・カバーが埋まり、リンクが足される', async () => {
    const creatorId = await mapCreator();
    const r = await saveCreatorProfile(
      db,
      dataDir,
      envelope({
        icon: await png(10),
        cover: await png(20),
        links: ['https://a.example/', 'https://b.example/']
      })
    );
    expect(r.creatorId).toBe(creatorId);
    expect(r.reflection?.icon).toBe('written');
    expect(r.reflection?.cover).toBe('written');
    expect(r.reflection?.links).toEqual({ added: 2, skipped: 0, failed: false });
    const c = await db.creator.findUniqueOrThrow({ where: { id: creatorId } });
    expect(c.iconPath).not.toBeNull();
    expect(c.coverPath).not.toBeNull();
    expect(await db.creatorLink.count({ where: { creatorId } })).toBe(2);
  });

  it('対応があれば、未設定の Creator に成人向けが入る（reflection.adult）', async () => {
    const creatorId = await mapCreator();
    const r = await saveCreatorProfile(db, dataDir, envelope({ adult: true }));
    expect(r.reflection?.adult).toBe('written');
    expect((await db.creator.findUniqueOrThrow({ where: { id: creatorId } })).adult).toBe(true);
    // 2 回目は既に値があるので触らない
    const again = await saveCreatorProfile(db, dataDir, envelope({ adult: false }));
    expect(again.reflection?.adult).toBe('kept');
    expect((await db.creator.findUniqueOrThrow({ where: { id: creatorId } })).adult).toBe(true);
  });

  it('adult を送らなければ reflection.adult は none', async () => {
    await mapCreator();
    expect((await saveCreatorProfile(db, dataDir, envelope())).reflection?.adult).toBe('none');
  });

  it('反映が失敗しても成功を返す（icon: failed）', async () => {
    const creatorId = await mapCreator();
    fs.writeFileSync(path.join(dataDir, 'creators'), 'x');
    const r = await saveCreatorProfile(db, dataDir, envelope({ icon: await png(10) }));
    expect(r.outcome).toBe('created');
    expect(r.reflection?.icon).toBe('failed');
    expect((await db.creator.findUniqueOrThrow({ where: { id: creatorId } })).iconPath).toBeNull();
    expect(await rows()).toHaveLength(1);
  });
});
