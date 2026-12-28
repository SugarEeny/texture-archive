// @vitest-environment node
/**
 * 採録一覧の「作品との紐付け」の結合テスト。
 *
 * `?linked=true|false` の絞り込み・DTO の `linkedContent` / `thumbnailUrl`・
 * 鍵 `?platformId=&externalId=` の完全一致を固定する。inbox.test.ts（投函と一覧の基本形）と
 * 分けてあるのは、こちらが **content を deleteMany する加害側**だから（同じ DB を共有すると
 * 互いの行を消す）。
 *
 * 採録と作品に relation は無く、同じ値を持つ列 `(platformId, externalId)` 同士の突き合わせで
 * 「紐付け」を決めている。突き合わせが**完全一致**であること（片方だけ一致する作品を
 * 拾わない）と、**ゴミ箱の作品も鍵を握っている**ことを重点的に見る。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { createInboxRouter } from './inbox';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';

// content / platform を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test134.db');
// 実 data/ を指すとユーザーの実データを触るため隔離する
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-linked-'));

const PLATFORM = 'テストプラットフォーム'.normalize('NFC');
const OTHER_PLATFORM = 'べつのサイト'.normalize('NFC');

const app = express();
// 本番と同じ上限（サムネイルを base64 で運ぶため。inbox.test.ts と同じ理由）
app.use(express.json({ limit: '2mb' }));
app.use(stubAuth());
app.use('/api', createInboxRouter(db, dataDir));
app.use(errorHandler);

type Body = Record<string, unknown>;

/** 最小の有効な PNG（1x1）。hasThumbnail を立てるためだけに使う */
const THUMB_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk' +
  'YPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

let platformId = 0;
let otherPlatformId = 0;

function envelope(externalId: string, over: Body = {}): Body {
  return {
    platform: PLATFORM,
    externalId,
    url: `https://example.com/work/${encodeURIComponent(externalId)}`,
    moduleVersion: 3,
    collectedAt: '2026-08-23T01:02:03.000Z',
    missing: [],
    payload: { title: `採録 ${externalId}`, creators: [], tagNames: [] },
    ...over
  };
}

/** 投函して採録 id を返す */
async function collect(externalId: string, over: Body = {}): Promise<number> {
  const res = await request(app).post('/api/inbox/collected').send(envelope(externalId, over));
  expect(res.status).toBe(201);
  return res.body.id as number;
}

/** 鍵付きの作品を作る。ゴミ箱に入れるなら deletedAt を渡す */
async function createKeyedContent(
  key: { platformId: number; externalId: string },
  over: { title?: string; deletedAt?: Date } = {}
): Promise<number> {
  const created = await db.content.create({
    data: {
      title: over.title ?? '作品',
      contentTypeId: 'manga',
      deletedAt: over.deletedAt,
      ...key
    },
    select: { id: true }
  });
  return created.id;
}

const list = (query = '') => request(app).get(`/api/inbox/collected${query}`);
const detail = (id: number) => request(app).get(`/api/inbox/collected/${id}`);

/** 一覧が返す DTO のうち、テストで見る欄だけ */
type Item = {
  id: number;
  externalId: string;
  hasThumbnail: boolean;
  thumbnailUrl: string | null;
  linkedContent: { id: number; title: string; deletedAt: string | null } | null;
};

const items = (res: request.Response): Item[] => res.body.items as Item[];
/** 順序は receivedAt 降順で同着が多いので、集合として比べる */
const externalIds = (res: request.Response): string[] =>
  items(res)
    .map((i) => i.externalId)
    .sort();

beforeEach(async () => {
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
  // db push 直後の DB はマスタが空なので、作品の FK が要る contentType を用意する
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  platformId = (await db.platform.create({ data: { name: PLATFORM }, select: { id: true } })).id;
  otherPlatformId = (
    await db.platform.create({ data: { name: OTHER_PLATFORM }, select: { id: true } })
  ).id;
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('GET /api/inbox/collected?linked=', () => {
  it('linked=true は同じ鍵の作品がある採録だけ、linked=false は無い採録だけを返し、total も絞り込み後の件数になる', async () => {
    await collect('A');
    await collect('B');
    await collect('C');
    await createKeyedContent({ platformId, externalId: 'A' });

    const linked = await list('?linked=true');
    const unlinked = await list('?linked=false');

    expect(linked.status).toBe(200);
    expect(externalIds(linked)).toEqual(['A']);
    expect(linked.body.total).toBe(1);
    expect(externalIds(unlinked)).toEqual(['B', 'C']);
    expect(unlinked.body.total).toBe(2);
  });

  it('無指定と不正な値（yes）は絞らない（400 にしない。purchases の一覧と同じ）', async () => {
    await collect('A');
    await collect('B');
    await createKeyedContent({ platformId, externalId: 'A' });

    const none = await list();
    const invalid = await list('?linked=yes');

    expect(none.body.total).toBe(2);
    expect(invalid.status).toBe(200);
    expect(invalid.body.total).toBe(2);
  });

  it('作品が1件も無ければ linked=false は全件、linked=true は0件（空集合の in / notIn が壊れない）', async () => {
    await collect('A');
    await collect('B');

    const unlinked = await list('?linked=false');
    const linked = await list('?linked=true');

    expect(unlinked.body.total).toBe(2);
    expect(externalIds(unlinked)).toEqual(['A', 'B']);
    expect(linked.status).toBe(200);
    expect(linked.body.total).toBe(0);
    expect(linked.body.items).toEqual([]);
  });

  it('ゴミ箱（deletedAt 非 null）の作品も鍵を握っているので linked=true 側に出る', async () => {
    // unique は deletedAt を見ないので、ゴミ箱の作品がある限り同じ鍵では作品を作れない。
    // 未紐付けに見せると「紐付けようとしたら 409」になる採録ができる
    await collect('A');
    await createKeyedContent({ platformId, externalId: 'A' }, { deletedAt: new Date() });

    const linked = await list('?linked=true');
    const unlinked = await list('?linked=false');

    expect(externalIds(linked)).toEqual(['A']);
    expect(unlinked.body.total).toBe(0);
  });

  it('?platform= / ?broken=true と linked=false は AND で効く', async () => {
    await collect('A');
    await collect('B');
    await collect('NG', { missing: ['title'], payload: { creators: [], tagNames: [] } });
    await collect('X', { platform: OTHER_PLATFORM });
    await createKeyedContent({ platformId, externalId: 'A' });

    const byPlatform = await list(`?linked=false&platform=${encodeURIComponent(OTHER_PLATFORM)}`);
    const broken = await list('?linked=false&broken=true');

    expect(externalIds(byPlatform)).toEqual(['X']);
    expect(byPlatform.body.total).toBe(1);
    expect(externalIds(broken)).toEqual(['NG']);
    expect(broken.body.total).toBe(1);
  });

  it('ページングと併用しても total と各ページの items が一致し、同じ行が跨らない', async () => {
    for (const ext of ['A', 'B', 'C', 'D', 'E']) await collect(ext);
    await createKeyedContent({ platformId, externalId: 'A' });
    await createKeyedContent({ platformId, externalId: 'B' });

    const first = await list('?linked=false&pageSize=2&page=1');
    const second = await list('?linked=false&pageSize=2&page=2');

    expect(first.body.total).toBe(3);
    expect(second.body.total).toBe(3);
    expect(first.body.items).toHaveLength(2);
    expect(second.body.items).toHaveLength(1);
    const seen = [...items(first), ...items(second)];
    expect(new Set(seen.map((i) => i.id)).size).toBe(3);
    for (const item of seen) expect(item.linkedContent).toBeNull();
  });
});

describe('linkedContent', () => {
  it('同じ鍵の作品があれば { id, title, deletedAt: null }、無ければ null', async () => {
    const withContent = await collect('A');
    const without = await collect('B');
    const contentId = await createKeyedContent(
      { platformId, externalId: 'A' },
      { title: '紐付いた作品' }
    );

    const res = await list();

    const byId = new Map(items(res).map((i) => [i.id, i]));
    expect(byId.get(withContent)?.linkedContent).toEqual({
      id: contentId,
      title: '紐付いた作品',
      deletedAt: null
    });
    expect(byId.get(without)?.linkedContent).toBeNull();
  });

  it('ゴミ箱の作品は deletedAt が ISO 文字列で入る（鍵を握っている事実を隠さない）', async () => {
    const id = await collect('A');
    const deletedAt = new Date('2026-08-30T12:00:00.000Z');
    await createKeyedContent({ platformId, externalId: 'A' }, { deletedAt });

    const res = await detail(id);

    expect(res.body.linkedContent).toMatchObject({ deletedAt: deletedAt.toISOString() });
  });

  it('platformId だけ / externalId だけ一致する作品は出ない（2 IN の superset を完全一致で落としている証拠）', async () => {
    // superset の引き方（platformId IN × externalId IN）だと (P, 'B') と (OTHER, 'A') の両方が
    // 候補に入る。鍵の完全一致で落とさないと、無関係の作品が紐付いて見える
    const id = await collect('A');
    await createKeyedContent({ platformId, externalId: 'B' });
    await createKeyedContent({ platformId: otherPlatformId, externalId: 'A' });

    const res = await detail(id);
    const linked = await list('?linked=true');

    expect(res.body.linkedContent).toBeNull();
    expect(linked.body.total).toBe(0);
  });

  it('externalId が NFD で投函されても NFC 保存の作品鍵と一致して linked になる', async () => {
    const nfc = 'バラード'.normalize('NFC');
    const nfd = 'バラード'.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    const contentId = await createKeyedContent({ platformId, externalId: nfc });
    const id = await collect(nfd);

    const res = await detail(id);
    const linked = await list('?linked=true');

    expect(res.body.linkedContent).toMatchObject({ id: contentId });
    expect(items(linked).map((i) => i.id)).toEqual([id]);
  });

  it('単品 GET /:id も一覧と同じ linkedContent / thumbnailUrl を持つ', async () => {
    const id = await collect('A', { thumbnail: THUMB_PNG });
    const contentId = await createKeyedContent({ platformId, externalId: 'A' });

    const single = await detail(id);
    const listed = await list();

    expect(single.status).toBe(200);
    expect(single.body.linkedContent).toMatchObject({ id: contentId });
    expect(single.body.thumbnailUrl).toBe(`/api/inbox/collected/${id}/thumbnail`);
    expect(single.body.linkedContent).toEqual(items(listed)[0].linkedContent);
    expect(single.body.thumbnailUrl).toBe(items(listed)[0].thumbnailUrl);
  });
});

describe('thumbnailUrl', () => {
  it('サムネイル有りなら配信口の URL、無ければ null。hasThumbnail は従来どおり', async () => {
    const withThumb = await collect('WITH', { thumbnail: THUMB_PNG });
    const without = await collect('WITHOUT');

    const res = await list();

    const byId = new Map(items(res).map((i) => [i.id, i]));
    expect(byId.get(withThumb)).toMatchObject({
      hasThumbnail: true,
      thumbnailUrl: `/api/inbox/collected/${withThumb}/thumbnail`
    });
    expect(byId.get(without)).toMatchObject({ hasThumbnail: false, thumbnailUrl: null });
    // 実体のパスは引き続き漏らさない（クライアントが辿れるのは URL だけ）
    for (const item of items(res)) expect(item).not.toHaveProperty('thumbnailPath');
  });
});

describe('GET /api/inbox/collected?platformId=&externalId=（鍵の完全一致）', () => {
  it('両方を指定すると同じ externalId が別プラットフォームにあっても混ざらず、高々1件', async () => {
    const mine = await collect('A');
    await collect('B');
    await collect('A', { platform: OTHER_PLATFORM });

    const res = await list(`?platformId=${platformId}&externalId=A`);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(items(res).map((i) => i.id)).toEqual([mine]);
  });

  it('externalId は NFC に寄せて突き合わせる（NFD で指定しても当たる）', async () => {
    const nfc = 'バラード'.normalize('NFC');
    const nfd = 'バラード'.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    const id = await collect(nfc);

    const res = await list(`?platformId=${platformId}&externalId=${encodeURIComponent(nfd)}`);

    expect(items(res).map((i) => i.id)).toEqual([id]);
  });

  it('platformId が数値でなければ 400 にせず空配列（platform 名の絞り込みと同じく検索であって投函ではない）', async () => {
    await collect('A');

    const res = await list('?platformId=abc&externalId=A');

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
    expect(res.body.total).toBe(0);
  });

  it('片方だけの指定もそれぞれ独立に効く', async () => {
    await collect('A');
    await collect('B');
    await collect('A', { platform: OTHER_PLATFORM });

    const byPlatform = await list(`?platformId=${platformId}`);
    const byExternalId = await list('?externalId=A');

    expect(externalIds(byPlatform)).toEqual(['A', 'B']);
    expect(byExternalId.body.total).toBe(2);
    expect(externalIds(byExternalId)).toEqual(['A', 'A']);
  });

  it('linked と併用できる（鍵で当てた1件が紐付け済みなら linked=false では出ない）', async () => {
    await collect('A');
    await createKeyedContent({ platformId, externalId: 'A' });

    const unlinked = await list(`?platformId=${platformId}&externalId=A&linked=false`);
    const linked = await list(`?platformId=${platformId}&externalId=A&linked=true`);

    expect(unlinked.body.total).toBe(0);
    expect(linked.body.total).toBe(1);
  });
});

describe('GET /api/inbox/collected?countOnly=1', () => {
  it('絞り込みを効かせた件数だけを { total } で返し、items と counts は返さない', async () => {
    await collect('A');
    await collect('B');
    await collect('C');
    await createKeyedContent({ platformId, externalId: 'A' });

    const all = await list('?countOnly=1');
    const unlinked = await list('?countOnly=1&linked=false');
    const byKey = await list(`?countOnly=1&platformId=${platformId}&externalId=B`);

    expect(all.status).toBe(200);
    expect(all.body).toEqual({ total: 3 });
    expect(unlinked.body).toEqual({ total: 2 });
    expect(byKey.body).toEqual({ total: 1 });
    expect(all.body).not.toHaveProperty('items');
    expect(all.body).not.toHaveProperty('counts');
  });

  it('countOnly が 1 以外なら従来どおり一覧を返す', async () => {
    await collect('A');
    const res = await list('?countOnly=0');
    expect(res.body.items).toHaveLength(1);
    expect(res.body).toHaveProperty('counts');
  });
});
