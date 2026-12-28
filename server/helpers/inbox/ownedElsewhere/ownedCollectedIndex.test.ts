// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createTestDb } from '../../../test/createTestApp';
import {
  getOwnedCollectedIndex,
  invalidateOwnedCollectedIndex,
  resetOwnedCollectedIndexForTest,
  OWNED_COLLECTED_TTL_MS
} from './ownedCollectedIndex';
import { titleKey } from './titleCompare';

// collectedMetadata / platform を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test245.db');
let platformId: number;
let seq = 0;

async function add(title: string | null, opts: { purchased?: boolean; payload?: string } = {}) {
  seq += 1;
  return db.collectedMetadata.create({
    data: {
      platformId,
      externalId: `e${seq}`,
      url: 'https://example.com/x',
      moduleVersion: 1,
      collectedAt: new Date('2026-01-01T00:00:00Z'),
      title,
      payload: opts.payload ?? JSON.stringify({ title: title ?? undefined }),
      purchasedAt: opts.purchased === false ? null : new Date('2026-01-01T00:00:00Z'),
      price: opts.purchased === false ? null : 500,
      currency: opts.purchased === false ? null : 'JPY'
    }
  });
}

describe('getOwnedCollectedIndex', () => {
  beforeEach(async () => {
    resetOwnedCollectedIndexForTest();
    await db.collectedMetadata.deleteMany();
    await db.platform.deleteMany();
    platformId = (await db.platform.create({ data: { name: 'siteA' } })).id;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('購入のある採録だけが載り、題名・出版社・作者を payload から読む', async () => {
    const owned = await add('【新作】魔女の旅', {
      payload: JSON.stringify({
        title: '魔女の旅',
        publisher: 'サークル',
        publisherExternalId: 'p1',
        primaryCreator: '作者',
        primaryCreatorExternalId: 'c1',
        creators: [{ name: '絵師', sourceRole: 'イラスト' }],
        articleBody: '長い本文'
      })
    });
    await add('未購入', { purchased: false });
    const idx = await getOwnedCollectedIndex(db);
    expect(idx.rows.map((r) => r.id)).toEqual([owned.id]);
    const r = idx.byId.get(owned.id);
    expect(r).toMatchObject({
      platformId,
      publisher: 'サークル',
      publisherExternalId: 'p1',
      primaryCreator: '作者',
      primaryCreatorExternalId: 'c1',
      creatorNames: ['絵師']
    });
    expect(idx.byKey.get(titleKey('魔女の旅'))).toEqual([owned.id]);
  });

  it('返す行に金額・購入日・作品の紐付きのキーが無い', async () => {
    await add('作品');
    const [r] = (await getOwnedCollectedIndex(db)).rows;
    const keys = Object.keys(r);
    for (const k of ['price', 'currency', 'purchasedAt', 'contentId', 'payload']) {
      expect(keys).not.toContain(k);
    }
  });

  it('2 回目は DB を引かず、invalidate 後は引き直す', async () => {
    await add('作品');
    const spy = vi.spyOn(db.collectedMetadata, 'findMany');
    const a = await getOwnedCollectedIndex(db);
    expect(await getOwnedCollectedIndex(db)).toBe(a);
    expect(spy).toHaveBeenCalledTimes(1);
    invalidateOwnedCollectedIndex();
    expect(await getOwnedCollectedIndex(db)).not.toBe(a);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('TTL 経過で引き直す', async () => {
    await add('作品');
    vi.useFakeTimers({ toFake: ['Date'] });
    const a = await getOwnedCollectedIndex(db);
    vi.setSystemTime(Date.now() + OWNED_COLLECTED_TTL_MS + 1);
    expect(await getOwnedCollectedIndex(db)).not.toBe(a);
  });

  it('走行中に invalidate すると、その結果はキャッシュに残らない', async () => {
    await add('古い');
    const original = db.collectedMetadata.findMany.bind(db.collectedMetadata);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.spyOn(db.collectedMetadata, 'findMany').mockImplementationOnce(((args: never) =>
      original(args).then(async (rows) => {
        await gate;
        return rows;
      })) as never);
    const running = getOwnedCollectedIndex(db);
    invalidateOwnedCollectedIndex();
    await add('新しい');
    release();
    await running;
    const next = await getOwnedCollectedIndex(db);
    expect(next.rows).toHaveLength(2);
  });

  it('壊れた payload・title が null の行でも落ちない', async () => {
    await add(null, { payload: '{not json' });
    await add(null, { payload: JSON.stringify({ title: 123, creators: 'x' }) });
    const idx = await getOwnedCollectedIndex(db);
    expect(idx.rows).toHaveLength(2);
    expect(idx.byKey.size).toBe(0);
  });

  it('失敗はキャッシュしない', async () => {
    await add('作品');
    vi.spyOn(db.collectedMetadata, 'findMany').mockRejectedValueOnce(new Error('boom'));
    await expect(getOwnedCollectedIndex(db)).rejects.toThrow('boom');
    expect((await getOwnedCollectedIndex(db)).rows).toHaveLength(1);
  });
});
