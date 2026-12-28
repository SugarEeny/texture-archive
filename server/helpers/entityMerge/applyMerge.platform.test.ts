// @vitest-environment node
/**
 * プラットフォームの統合（`previewMerge` / `applyMerge` の kind='platform'）の結合テスト。
 * Platform / Content 等を deleteMany するため専用 numbered DB（test225）を使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { HttpError } from '../HttpError';
import { findPlatformByName } from '../platformLookup';
import { applyMerge } from './applyMerge';
import { previewMerge } from './previewMerge';
import type { EntityMergeInput } from './types';

const db = createTestDb('test225.db');

function statusOf(fn: () => Promise<unknown>): Promise<number> {
  return fn().then(
    () => 200,
    (e: unknown) => (e instanceof HttpError ? e.status : -1)
  );
}

async function makePlatform(
  name: string,
  extra: { type?: string; sourceName?: string; provisional?: boolean; iconPath?: string } = {}
): Promise<number> {
  return (await db.platform.create({ data: { name, ...extra } })).id;
}

async function makeContent(
  platformId: number,
  externalId: string | null,
  title = `作品-${Math.random()}`
): Promise<number> {
  return (
    await db.content.create({ data: { title, contentTypeId: 'manga', platformId, externalId } })
  ).id;
}

async function makeContract(platformId: number): Promise<number> {
  return (
    await db.subscriptionContract.create({
      data: { platformId, amount: 500, currency: 'JPY', cycle: 'monthly', startedAt: new Date() }
    })
  ).id;
}

async function makeMetadata(platformId: number, externalId: string): Promise<number> {
  return (
    await db.collectedMetadata.create({
      data: {
        platformId,
        externalId,
        url: 'https://example.com/x',
        payload: '{}',
        moduleVersion: 1,
        collectedAt: new Date()
      }
    })
  ).id;
}

async function makeProfile(platformId: number, creatorExternalId: string): Promise<number> {
  return (
    await db.collectedCreatorProfile.create({
      data: { platformId, creatorExternalId, name: 'n', lastSeenAt: new Date() }
    })
  ).id;
}

/** 受け皿 5 表それぞれについて「人の印のある行 / 無い行」を作る関数。鍵は key で決まる */
interface InboxFixture {
  name: string;
  make: (platformId: number, key: string, marked: boolean) => Promise<void>;
  /** そのプラットフォームの行（id と鍵） */
  rowsOf: (platformId: number) => Promise<Array<{ id: number; key: string }>>;
}

const INBOX_FIXTURES: InboxFixture[] = [
  {
    name: 'collected_metadata（取り込み済みの束）',
    make: async (platformId, key, marked) => {
      const id = await makeMetadata(platformId, key);
      if (marked) {
        await db.collectedFileSet.create({
          data: {
            collectedId: id,
            state: 'complete',
            kind: 'images',
            manifest: '[]',
            fileCount: 0,
            totalBytes: 0,
            collectedAt: new Date(),
            importedAt: new Date()
          }
        });
      }
    },
    rowsOf: async (platformId) =>
      (await db.collectedMetadata.findMany({ where: { platformId } })).map((r) => ({
        id: r.id,
        key: r.externalId
      }))
  },
  {
    name: 'collected_payments（取り込まない印）',
    make: async (platformId, paymentId, marked) => {
      await db.collectedPayment.create({
        data: {
          platformId,
          paymentId,
          paidAt: new Date(),
          paidDay: '2026-01-01',
          amount: 100,
          currency: 'JPY',
          payeeExternalId: 'p',
          payeeName: 'p',
          ...(marked && { skippedAt: new Date() })
        }
      });
    },
    rowsOf: async (platformId) =>
      (await db.collectedPayment.findMany({ where: { platformId } })).map((r) => ({
        id: r.id,
        key: r.paymentId
      }))
  },
  {
    name: 'collected_plans（結んだプラン）',
    make: async (platformId, planExternalId, marked) => {
      let planId: number | undefined;
      if (marked) {
        const cr = await db.creator.create({ data: { name: `cr-${Math.random()}` } });
        planId = (
          await db.subscriptionPlan.create({ data: { authorId: cr.id, name: 'pl', tier: 1 } })
        ).id;
      }
      await db.collectedPlan.create({
        data: {
          platformId,
          creatorExternalId: 'c',
          creatorName: 'c',
          planExternalId,
          name: 'n',
          fee: 100,
          currency: 'JPY',
          position: 0,
          lastSeenAt: new Date(),
          ...(planId !== undefined && { planId })
        }
      });
    },
    rowsOf: async (platformId) =>
      (await db.collectedPlan.findMany({ where: { platformId } })).map((r) => ({
        id: r.id,
        key: r.planExternalId
      }))
  },
  {
    name: 'collected_creator_profiles（反映先）',
    make: async (platformId, key, marked) => {
      const cr = marked ? await db.creator.create({ data: { name: `cr-${Math.random()}` } }) : null;
      await db.collectedCreatorProfile.create({
        data: {
          platformId,
          creatorExternalId: key,
          name: 'n',
          lastSeenAt: new Date(),
          ...(cr && { reflectedCreatorId: cr.id })
        }
      });
    },
    rowsOf: async (platformId) =>
      (await db.collectedCreatorProfile.findMany({ where: { platformId } })).map((r) => ({
        id: r.id,
        key: r.creatorExternalId
      }))
  },
  {
    name: 'collected_publisher_profiles（反映先）',
    make: async (platformId, key, marked) => {
      const pub = marked
        ? await db.publisher.create({ data: { name: `pub-${Math.random()}` } })
        : null;
      await db.collectedPublisherProfile.create({
        data: {
          platformId,
          publisherExternalId: key,
          name: 'n',
          lastSeenAt: new Date(),
          ...(pub && { reflectedPublisherId: pub.id })
        }
      });
    },
    rowsOf: async (platformId) =>
      (await db.collectedPublisherProfile.findMany({ where: { platformId } })).map((r) => ({
        id: r.id,
        key: r.publisherExternalId
      }))
  }
];

const input = (
  fromId: number,
  toId: number,
  keepName: EntityMergeInput['keepName'] = 'to'
): EntityMergeInput => ({ fromId, toId, keepName });

beforeEach(async () => {
  await db.collectedPayment.deleteMany();
  await db.collectedPlan.deleteMany();
  await db.collectedPublisherProfile.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.publisher.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.collectedCreatorProfile.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.creatorRoleAlias.deleteMany();
  await db.siteTermAlias.deleteMany();
  await db.creatorLink.deleteMany();
  await db.subscriptionContract.deleteMany();
  await db.content.deleteMany();
  await db.platformDomain.deleteMany();
  await db.platformAlias.deleteMany();
  await db.platformRedirect.deleteMany();
  await db.platform.deleteMany();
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
});

afterAll(async () => {
  await db.$disconnect();
});

describe('platform の統合', () => {
  it('作品・契約・ドメイン・リンクを to へ付け替え、from を消す', async () => {
    const from = await makePlatform('旧');
    const to = await makePlatform('新');
    const c1 = await makeContent(from, 'a');
    const contract = await makeContract(from);
    await db.platformDomain.create({ data: { platformId: from, domain: 'old.example.com' } });
    const creator = await db.creator.create({ data: { name: `cr-${Math.random()}` } });
    const link = await db.creatorLink.create({
      data: {
        creatorId: creator.id,
        platformId: from,
        url: 'https://old.example.com/u',
        sortOrder: 0
      }
    });

    const result = await applyMerge(db, 'platform', input(from, to));

    expect(result.counts).toMatchObject({ contents: 1, contracts: 1, domains: 1, aliases: 0 });
    expect(result.counts.favorites).toBeUndefined();
    expect(await db.platform.findUnique({ where: { id: from } })).toBeNull();
    expect((await db.content.findUnique({ where: { id: c1 } }))?.platformId).toBe(to);
    expect(
      (await db.subscriptionContract.findUnique({ where: { id: contract } }))?.platformId
    ).toBe(to);
    expect(
      (await db.platformDomain.findUnique({ where: { domain: 'old.example.com' } }))?.platformId
    ).toBe(to);
    expect((await db.creatorLink.findUnique({ where: { id: link.id } }))?.platformId).toBe(to);
  });

  it('対応表は to 優先で、from にしか無い鍵は移る', async () => {
    const from = await makePlatform('旧');
    const to = await makePlatform('新');
    const cr = (await db.creator.create({ data: { name: `cr-${Math.random()}` } })).id;
    await db.collectedPayeeCreator.createMany({
      data: [
        { platformId: from, payeeExternalId: 'both', creatorId: cr },
        { platformId: from, payeeExternalId: 'only-from', creatorId: cr },
        { platformId: to, payeeExternalId: 'both', creatorId: cr }
      ]
    });
    await applyMerge(db, 'platform', input(from, to));
    const rows = await db.collectedPayeeCreator.findMany({ orderBy: { payeeExternalId: 'asc' } });
    expect(rows.map((r) => [r.platformId, r.payeeExternalId])).toEqual([
      [to, 'both'],
      [to, 'only-from']
    ]);
  });

  it('受け皿は両側にある鍵で to が残り、片側だけなら移る。件数は下見と一致する', async () => {
    const from = await makePlatform('旧');
    const to = await makePlatform('新');
    await makeMetadata(from, 'both');
    const toBoth = await makeMetadata(to, 'both');
    await makeMetadata(from, 'only-from');
    await makeProfile(from, 'p1');

    const preview = await previewMerge(db, 'platform', input(from, to));
    expect(preview.counts).toMatchObject({ inboxRows: 3, inboxDropped: 1 });

    const applied = await applyMerge(db, 'platform', input(from, to));
    expect(applied.counts).toEqual(preview.counts);
    const meta = await db.collectedMetadata.findMany({ orderBy: { externalId: 'asc' } });
    expect(meta.map((m) => [m.platformId, m.externalId])).toEqual([
      [to, 'both'],
      [to, 'only-from']
    ]);
    expect(meta[0]?.id).toBe(toBoth);
    expect((await db.collectedCreatorProfile.findMany()).map((p) => p.platformId)).toEqual([to]);
  });

  it('name / sourceName / 別名が to の別名になり、旧名で to を引ける', async () => {
    const from = await makePlatform('旧', { sourceName: '旧-src' });
    const to = await makePlatform('新');
    await db.platformAlias.create({ data: { name: '旧の別名', platformId: from } });

    await applyMerge(db, 'platform', input(from, to));

    const aliases = (await db.platformAlias.findMany({ where: { platformId: to } })).map(
      (a) => a.name
    );
    expect(aliases.sort()).toEqual(['旧', '旧-src', '旧の別名'].sort());
    for (const n of ['旧', '旧-src', '旧の別名']) {
      expect((await findPlatformByName(db, n))?.id).toBe(to);
    }
  });

  it("keepName='from' は to の旧名が別名になり、finalName と同じ別名は残らない", async () => {
    const from = await makePlatform('旧');
    const to = await makePlatform('新');

    await applyMerge(db, 'platform', input(from, to, 'from'));

    expect((await db.platform.findUnique({ where: { id: to } }))?.name).toBe('旧');
    const aliases = (await db.platformAlias.findMany({ where: { platformId: to } })).map(
      (a) => a.name
    );
    expect(aliases).toEqual(['新']);
  });

  it('to.sourceName と同じ別名は残さない', async () => {
    const from = await makePlatform('旧', { sourceName: 'shared' });
    const to = await makePlatform('新', { sourceName: 'x-src' });
    await db.platformAlias.create({ data: { name: 'x-src', platformId: from } });
    await applyMerge(db, 'platform', input(from, to));
    const aliases = (await db.platformAlias.findMany({ where: { platformId: to } })).map(
      (a) => a.name
    );
    expect(aliases).not.toContain('x-src');
    expect(aliases).toContain('shared');
  });

  // 名前解決は name → sourceName → 別名の順なので、他の行の sourceName と同じ別名は永遠に当たらない
  it('他の行の sourceName と同じ名前は別名にしない', async () => {
    await makePlatform('第三者', { sourceName: '旧' });
    const from = await makePlatform('旧');
    const from2 = await makePlatform('旧2');
    const to = await makePlatform('新');

    await applyMerge(db, 'platform', input(from, to));
    // 重ならない名前は今どおり別名になる（対照）
    await applyMerge(db, 'platform', input(from2, to));

    const aliases = (await db.platformAlias.findMany({ where: { platformId: to } })).map(
      (a) => a.name
    );
    expect(aliases).toEqual(['旧2']);
  });

  it('from の name が to の sourceName と同じなら別名にしない（sourceName で既に当たる）', async () => {
    const from = await makePlatform('同じ名');
    const to = await makePlatform('新', { sourceName: '同じ名' });
    await applyMerge(db, 'platform', input(from, to));
    expect(await db.platformAlias.count({ where: { platformId: to } })).toBe(0);
    expect((await findPlatformByName(db, '同じ名'))?.id).toBe(to);
  });

  it('to の provisional が false になり、アイコンは to 優先（無ければ from）', async () => {
    const from = await makePlatform('旧', { iconPath: 'platforms/1/from.svg' });
    const to = await makePlatform('新', { provisional: true });
    await applyMerge(db, 'platform', input(from, to));
    const after = await db.platform.findUnique({ where: { id: to } });
    expect(after?.provisional).toBe(false);
    expect(after?.iconPath).toBe('platforms/1/from.svg');

    const f2 = await makePlatform('旧2', { iconPath: 'f2.svg' });
    const t2 = await makePlatform('新2', { iconPath: 't2.svg' });
    await applyMerge(db, 'platform', input(f2, t2));
    expect((await db.platform.findUnique({ where: { id: t2 } }))?.iconPath).toBe('t2.svg');
  });

  it('種別違い + 作品ありは 409 で何も変わらない。受け皿だけなら通る', async () => {
    const from = await makePlatform('旧', { type: 'purchase' });
    const to = await makePlatform('新', { type: 'subscription' });
    await makeContent(from, null);
    expect(await statusOf(() => applyMerge(db, 'platform', input(from, to)))).toBe(409);
    expect(await db.platform.findUnique({ where: { id: from } })).not.toBeNull();

    await db.content.deleteMany();
    await makeMetadata(from, 'm1');
    expect(await statusOf(() => applyMerge(db, 'platform', input(from, to)))).toBe(200);
  });

  it('作品の externalId が衝突すると 409 で作品名が文言に出る', async () => {
    const from = await makePlatform('旧');
    const to = await makePlatform('新');
    await makeContent(from, 'dup', '衝突する作品');
    await makeContent(to, 'dup');
    try {
      await applyMerge(db, 'platform', input(from, to));
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(HttpError);
      expect((e as HttpError).status).toBe(409);
      expect((e as HttpError).message).toContain('衝突する作品');
    }
    expect(await db.platform.findUnique({ where: { id: from } })).not.toBeNull();
  });
});

describe.each(INBOX_FIXTURES)('受け皿の人の印: $name', ({ make, rowsOf }) => {
  async function setup(fromMarked: boolean, toMarked: boolean) {
    const from = await makePlatform('旧');
    const to = await makePlatform('新');
    await make(from, 'k', fromMarked);
    await make(to, 'k', toMarked);
    return { from, to };
  }

  it('from だけに印があれば from の行が残り、to の行が消える', async () => {
    const { from, to } = await setup(true, false);
    const fromRow = (await rowsOf(from))[0];
    const preview = await previewMerge(db, 'platform', input(from, to));
    expect(preview.counts).toMatchObject({ inboxRows: 1, inboxDropped: 1 });
    const applied = await applyMerge(db, 'platform', input(from, to));
    expect(applied.counts).toEqual(preview.counts);
    expect(await rowsOf(to)).toEqual([fromRow]);
    expect(await rowsOf(from)).toEqual([]);
  });

  it('両方に印があれば to の行が残る', async () => {
    const { from, to } = await setup(true, true);
    const toRow = (await rowsOf(to))[0];
    await applyMerge(db, 'platform', input(from, to));
    expect(await rowsOf(to)).toEqual([toRow]);
  });

  it('to だけに印があれば to の行が残る', async () => {
    const { from, to } = await setup(false, true);
    const toRow = (await rowsOf(to))[0];
    await applyMerge(db, 'platform', input(from, to));
    expect(await rowsOf(to)).toEqual([toRow]);
  });

  it('どちらにも印が無ければ to の行が残る', async () => {
    const { from, to } = await setup(false, false);
    const toRow = (await rowsOf(to))[0];
    await applyMerge(db, 'platform', input(from, to));
    expect(await rowsOf(to)).toEqual([toRow]);
  });
});

describe('platform の引き継ぎ先の記録（PlatformRedirect）', () => {
  it('A→B で (A, A の名前, B) が 1 行記録される', async () => {
    const a = await makePlatform('A名');
    const b = await makePlatform('B名');
    await applyMerge(db, 'platform', input(a, b));
    const rows = await db.platformRedirect.findMany();
    expect(rows).toEqual([{ fromPlatformId: a, fromName: 'A名', toPlatformId: b }]);
  });

  it('A→B のあと B→C で A→C と B→C の 2 行になる（常に 1 ホップ）', async () => {
    const a = await makePlatform('A名');
    const b = await makePlatform('B名');
    const c = await makePlatform('C名');
    await applyMerge(db, 'platform', input(a, b));
    await applyMerge(db, 'platform', input(b, c));
    const rows = await db.platformRedirect.findMany({ orderBy: { fromPlatformId: 'asc' } });
    expect(rows).toEqual([
      { fromPlatformId: a, fromName: 'A名', toPlatformId: c },
      { fromPlatformId: b, fromName: 'B名', toPlatformId: c }
    ]);
  });

  it('引き継ぎ先を DELETE すると、それを指す記録も消える（Cascade）', async () => {
    const a = await makePlatform('A名');
    const b = await makePlatform('B名');
    await applyMerge(db, 'platform', input(a, b));
    await db.platform.delete({ where: { id: b } });
    expect(await db.platformRedirect.count()).toBe(0);
  });
});
