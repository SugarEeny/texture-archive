// @vitest-environment node
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createTestDb } from '../../../test/createTestApp';
import { HttpError } from '../../HttpError';
import type { PublisherProfileEnvelope } from './publisherProfilesSchema';
import { savePublisherProfile } from './savePublisherProfile';
import { MAX_COLLECTED_THUMBNAIL_BYTES, MAX_PROFILE_IMAGE_BYTES } from '../collectedThumbnail';

// platform / publisher / 受け皿を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test216.db');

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
  over: Partial<PublisherProfileEnvelope['publisher']> = {}
): PublisherProfileEnvelope => ({
  platform: 'サイトA',
  publisher: { externalId: 'p1', name: 'サークル', ...over }
});

async function cleanDb() {
  await db.collectedPublisherProfile.deleteMany();
  await db.collectedSitePublisher.deleteMany();
  await db.publisher.deleteMany();
  await db.platform.deleteMany();
}

const rows = () => db.collectedPublisherProfile.findMany();
const profileDir = () => path.join(dataDir, '.inbox', 'publisher-profiles');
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
  return err as HttpError;
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-save-publisher-profile-'));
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

describe('savePublisherProfile: 検証', () => {
  it('画像が不正（SVG・壊れた base64・10 MiB 超）なら 400 で何も作られない', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64');
    const err = await expect400(
      savePublisherProfile(db, dataDir, envelope({ icon: svg })),
      'publisher.icon'
    );
    expect(err.extra).toMatchObject({ path: ['publisher', 'icon'] });
    await expect400(savePublisherProfile(db, dataDir, envelope({ icon: '!!!' })), 'publisher.icon');
    await expect400(
      savePublisherProfile(
        db,
        dataDir,
        envelope({ icon: await paddedPng(MAX_PROFILE_IMAGE_BYTES + 1) })
      ),
      'バイト以内'
    );
    expect(await rows()).toHaveLength(0);
    expect(filesUnder(profileDir())).toEqual([]);
  });

  it('作品サムネイルの上限（1 MiB）を超えるアイコンも、10 MiB までなら受ける', async () => {
    const big = await paddedPng(MAX_COLLECTED_THUMBNAIL_BYTES + 1);
    const res = await savePublisherProfile(db, dataDir, envelope({ icon: big }));
    expect(res.outcome).toBe('created');
    expect(filesUnder(profileDir())).toHaveLength(1);
  });

  it('未登録の platform は仮登録（purchase）して受け、platformProvisional: true を返す', async () => {
    const r = await savePublisherProfile(db, dataDir, { ...envelope(), platform: '無いサイト' });
    expect(r.outcome).toBe('created');
    expect(r.platformProvisional).toBe(true);
    const p = await db.platform.findUniqueOrThrow({ where: { name: '無いサイト' } });
    expect(p).toMatchObject({
      provisional: true,
      sourceName: '無いサイト',
      type: 'purchase'
    });
    expect(await rows()).toHaveLength(1);
  });

  it('platformType が送られれば、その種別で仮登録する', async () => {
    await savePublisherProfile(db, dataDir, {
      ...envelope(),
      platform: '種別つきサイト',
      platformType: 'subscription'
    });
    const p = await db.platform.findUniqueOrThrow({ where: { name: '種別つきサイト' } });
    expect(p.type).toBe('subscription');
  });

  it('登録済みの platform なら platformProvisional のキーを出さない', async () => {
    expect(await savePublisherProfile(db, dataDir, envelope())).not.toHaveProperty(
      'platformProvisional'
    );
  });
});

describe('savePublisherProfile: 保存', () => {
  it('初回 created → 同じ内容で unchanged → 1 項目変えて updated', async () => {
    const e = envelope({ nameReading: 'さーくる' });
    expect((await savePublisherProfile(db, dataDir, e)).outcome).toBe('created');
    const first = (await rows())[0];
    expect((await savePublisherProfile(db, dataDir, e)).outcome).toBe('unchanged');
    expect((await rows())[0].lastSeenAt.getTime()).toBeGreaterThanOrEqual(
      first.lastSeenAt.getTime()
    );
    const r = await savePublisherProfile(db, dataDir, envelope({ nameReading: 'サークル' }));
    expect(r.outcome).toBe('updated');
    expect(await rows()).toHaveLength(1);
  });

  it('同じ画像の再投函は unchanged', async () => {
    const icon = await png(10);
    await savePublisherProfile(db, dataDir, envelope({ icon }));
    expect((await savePublisherProfile(db, dataDir, envelope({ icon }))).outcome).toBe('unchanged');
  });

  it('後勝ちで名前が上書きされ、読みを省くと null になる', async () => {
    await savePublisherProfile(db, dataDir, envelope({ nameReading: 'さーくる' }));
    await savePublisherProfile(db, dataDir, envelope({ name: '改名' }));
    const row = (await rows())[0];
    expect(row.name).toBe('改名');
    expect(row.nameReading).toBeNull();
  });

  it('icon を省いた再投函は前の画像のパスを残す', async () => {
    await savePublisherProfile(db, dataDir, envelope({ icon: await png(10) }));
    const before = (await rows())[0].iconPath;
    expect(before).not.toBeNull();
    const r = await savePublisherProfile(db, dataDir, envelope({ nameReading: 'よみ' }));
    expect(r.outcome).toBe('updated');
    expect((await rows())[0].iconPath).toBe(before);
    expect(filesUnder(profileDir())).toHaveLength(1);
  });

  it('icon を差し替えると受け皿の古い画像ファイルが消える', async () => {
    await savePublisherProfile(db, dataDir, envelope({ icon: await png(10) }));
    const before = (await rows())[0];
    await savePublisherProfile(db, dataDir, envelope({ icon: await png(200) }));
    const after = (await rows())[0];
    expect(after.iconPath).not.toBe(before.iconPath);
    expect(fs.existsSync(path.join(dataDir, before.iconPath!))).toBe(false);
    expect(fs.existsSync(path.join(dataDir, after.iconPath!))).toBe(true);
  });

  it('トランザクションが失敗したら新しく書いた画像が残らず、前の画像は残る', async () => {
    await savePublisherProfile(db, dataDir, envelope({ icon: await png(10) }));
    const before = (await rows())[0];
    const failing = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === '$transaction') return () => Promise.reject(new Error('boom'));
        return Reflect.get(target, prop, receiver);
      }
    });
    await expect(
      savePublisherProfile(failing, dataDir, envelope({ icon: await png(200) }))
    ).rejects.toThrow('boom');
    expect(filesUnder(profileDir())).toEqual([path.join(dataDir, before.iconPath!)]);
    expect((await rows())[0].iconPath).toBe(before.iconPath);
  });

  it('初回の保存でトランザクションが失敗したら画像は 1 枚も残らない', async () => {
    const failing = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === '$transaction') return () => Promise.reject(new Error('boom'));
        return Reflect.get(target, prop, receiver);
      }
    });
    await expect(
      savePublisherProfile(failing, dataDir, envelope({ icon: await png(10) }))
    ).rejects.toThrow('boom');
    expect(filesUnder(profileDir())).toEqual([]);
    expect(await rows()).toHaveLength(0);
  });
});

describe('savePublisherProfile: 反映', () => {
  it('対応が無ければ publisherId: null / reflection: null で、行は保存される', async () => {
    const r = await savePublisherProfile(db, dataDir, envelope({ nameReading: 'よみ' }));
    expect(r).toEqual({ outcome: 'created', publisherId: null, reflection: null });
    expect(await rows()).toHaveLength(1);
  });

  async function mapPublisher() {
    const publisher = await db.publisher.create({ data: { name: 'サークル' } });
    await db.collectedSitePublisher.create({
      data: { platformId, publisherExternalId: 'p1', publisherId: publisher.id }
    });
    return publisher.id;
  }

  it('対応があれば Publisher の空のアイコン・読みが埋まる（応答は状態の文字列だけ）', async () => {
    const publisherId = await mapPublisher();
    const r = await savePublisherProfile(
      db,
      dataDir,
      envelope({ icon: await png(10), nameReading: 'さーくる' })
    );
    expect(r).toEqual({
      outcome: 'created',
      publisherId,
      reflection: { icon: 'written', nameReading: 'written' }
    });
    const p = await db.publisher.findUniqueOrThrow({ where: { id: publisherId } });
    expect(p.iconPath).not.toBeNull();
    expect(p.nameReading).toBe('さーくる');
    const row = (await rows())[0];
    expect(row.reflectedPublisherId).toBe(publisherId);
  });

  it('同じ内容の再投函でも反映を呼ぶ（人が消した値は埋め直さない）', async () => {
    const publisherId = await mapPublisher();
    const e = envelope({ nameReading: 'さーくる' });
    await savePublisherProfile(db, dataDir, e);
    await db.publisher.update({ where: { id: publisherId }, data: { nameReading: null } });
    const r = await savePublisherProfile(db, dataDir, e);
    expect(r.outcome).toBe('unchanged');
    expect(r.reflection?.nameReading).toBe('kept');
    expect(
      (await db.publisher.findUniqueOrThrow({ where: { id: publisherId } })).nameReading
    ).toBeNull();
  });

  it('反映が失敗しても成功を返す（icon: failed）', async () => {
    const publisherId = await mapPublisher();
    fs.writeFileSync(path.join(dataDir, 'publishers'), 'x');
    const r = await savePublisherProfile(db, dataDir, envelope({ icon: await png(10) }));
    expect(r.outcome).toBe('created');
    expect(r.reflection?.icon).toBe('failed');
    expect(
      (await db.publisher.findUniqueOrThrow({ where: { id: publisherId } })).iconPath
    ).toBeNull();
    expect(await rows()).toHaveLength(1);
  });
});
