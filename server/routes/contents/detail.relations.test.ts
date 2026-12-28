// @vitest-environment node
/**
 * 作品詳細 GET /contents/:id の relations / nextWork。
 * contents / content_relations を無条件 deleteMany するため専用 numbered DB（test280）を使う。
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';
import { createContentsRouter } from '../contents';
import { resetBusyContentsForTest } from '../../helpers/uploadTasks/busyContents';
import { toOwnedColumns, externalPairKey } from '../../helpers/contentRelations/relationPair';
import type { RelationRole } from '../../helpers/contentRelations/roles';
import type { ContentRelationDto } from '../../helpers/contentRelations/types';

const db = createTestDb('test280.db');

function appFor(allowedMaturityIds: string[] | null) {
  const app = express();
  app.use(express.json());
  app.use(
    stubAuth(
      allowedMaturityIds
        ? { role: 'user', allowedMaturityIds, allowUnrated: true }
        : { role: 'admin' }
    )
  );
  app.use('/api', createContentsRouter(db, '/tmp/test-data'));
  return app;
}
const app = appFor(null);
const restricted = appFor(['all']);

let seriesId: number;

async function make(title: string, data: Record<string, unknown> = {}): Promise<number> {
  const c = await db.content.create({ data: { title, contentTypeId: 'manga', ...data } });
  return c.id;
}

async function relate(selfId: number, partnerId: number, role: RelationRole, at?: string) {
  const row = await db.contentRelation.create({
    data: {
      ...toOwnedColumns(selfId, partnerId, role),
      ...(at ? { createdAt: new Date(at) } : {})
    }
  });
  return row.id;
}

async function relateExternal(selfId: number, title: string, role: RelationRole, at?: string) {
  const row = await db.contentRelation.create({
    data: {
      contentId: selfId,
      role,
      externalTitle: title,
      externalUrl: `https://www.example.com/${encodeURIComponent(title)}`,
      pairKey: externalPairKey(selfId, `example.com/${title}`),
      ...(at ? { createdAt: new Date(at) } : {})
    }
  });
  return row.id;
}

async function detail(id: number, target = app) {
  const res = await request(target).get(`/api/contents/${id}`);
  expect(res.status).toBe(200);
  return res.body;
}

const summary = (relations: ContentRelationDto[]) =>
  relations.map((r) => [r.role, r.work ? r.work.title : r.external.title]);

const nextTitle = (body: {
  nextWork: import('../../helpers/contentRelations/types').NextWorkDto | null;
}) => {
  const next = body.nextWork;
  if (!next) return null;
  if (next.source === 'series') return `series:${next.work.title}`;
  return `relation:${next.relation.work?.title ?? next.relation.external?.title}`;
};

beforeAll(async () => {
  await ensureTestUser(db);
  for (const id of ['all', 'r18']) {
    await db.maturityRating.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'manga' },
    update: {}
  });
});

beforeEach(async () => {
  await db.uploadTask.deleteMany();
  resetBusyContentsForTest();
  await db.content.deleteMany({ where: { parentContentId: { not: null } } });
  await db.content.deleteMany();
  await db.series.deleteMany();
  await db.platform.deleteMany();
  seriesId = (await db.series.create({ data: { title: 'シリーズ' } })).id;
});

afterAll(async () => {
  await db.uploadTask.deleteMany();
  await db.content.deleteMany({ where: { parentContentId: { not: null } } });
  await db.content.deleteMany();
  await db.series.deleteMany();
  await db.platform.deleteMany();
  await db.$disconnect();
});

describe('GET /contents/:id の relations', () => {
  it('関連が無ければ空配列と null', async () => {
    const body = await detail(await make('単独'));
    expect(body.relations).toEqual([]);
    expect(body.nextWork).toBeNull();
  });

  it('両側で逆の役割として見える', async () => {
    const a = await make('小説');
    const b = await make('挿絵');
    await relate(a, b, 'illustration');
    expect(summary((await detail(a)).relations)).toEqual([['illustration', '挿絵']]);
    expect(summary((await detail(b)).relations)).toEqual([['text', '小説']]);
  });

  it('相手の情報（サムネ・進捗・プラットフォーム名・メモ・アップロード状態）を返す', async () => {
    const platform = await db.platform.create({ data: { name: '販売サイト' } });
    const a = await make('A');
    const b = await make('B', {
      platformId: platform.id,
      thumbnailPath: 'x.webp',
      volNumber: 2,
      contentFiles: { create: [{ fileIndex: 0, length: 100 }] },
      contentProgress: { create: [{ userId: TEST_USER_ID, fileIndex: 0, position: 40 }] }
    });
    const id = await relate(a, b, 'related');
    await db.contentRelation.update({ where: { id }, data: { note: 'おまけ' } });
    await db.uploadTask.create({
      data: {
        id: 'r1',
        userId: TEST_USER_ID,
        usernameSnapshot: 'tester',
        contentId: b,
        titleSnapshot: 't',
        mode: 'create',
        status: 'uploading',
        fileCount: 1,
        totalBytes: 1n,
        slotsJson: '[]',
        startedAt: new Date(),
        heartbeatAt: new Date()
      }
    });
    resetBusyContentsForTest();
    expect((await detail(a)).relations).toEqual([
      {
        id,
        role: 'related',
        note: 'おまけ',
        external: null,
        work: {
          id: b,
          title: 'B',
          thumbnailUrl: `/api/media/${b}/thumbnail`,
          contentTypeId: 'manga',
          platformName: '販売サイト',
          volNumber: 2,
          progressPercent: 40,
          isCompleted: false,
          uploadState: 'uploading'
        }
      }
    ]);
  });

  it('未所持の相手は題名・URL・ホスト名を返す', async () => {
    const a = await make('A');
    const id = await relateExternal(a, 'x', 'full');
    expect((await detail(a)).relations).toEqual([
      {
        id,
        role: 'full',
        note: null,
        work: null,
        external: { title: 'x', url: 'https://www.example.com/x', host: 'www.example.com' }
      }
    ]);
  });

  it('バリアントから開いても本体の関連と次の作品を返す', async () => {
    const main = await make('本体', { seriesId, volNumber: 1 });
    const variant = await make('版違い', { parentContentId: main });
    const other = await make('挿絵');
    await make('2巻', { seriesId, volNumber: 2 });
    await relate(main, other, 'illustration');
    const body = await detail(variant);
    expect(summary(body.relations)).toEqual([['illustration', '挿絵']]);
    expect(nextTitle(body)).toBe('series:2巻');
  });

  it('ゴミ箱の相手は出さない', async () => {
    const a = await make('A');
    await relate(a, await make('消した', { deletedAt: new Date() }), 'sequel');
    const body = await detail(a);
    expect(body.relations).toEqual([]);
    expect(body.nextWork).toBeNull();
  });

  it('視聴制限で見えない相手は一覧に出さない', async () => {
    const a = await make('A', { maturityRatingId: 'all' });
    await relate(a, await make('R18', { maturityRatingId: 'r18' }), 'related');
    await relate(a, await make('OK', { maturityRatingId: 'all' }), 'related');
    const body = await detail(a, restricted);
    expect(summary(body.relations)).toEqual([['related', 'OK']]);
    expect(JSON.stringify(body)).not.toContain('R18');
  });

  it('役割の順 → 登録順に並ぶ', async () => {
    const a = await make('A');
    await relate(a, await make('関連'), 'related', '2026-01-01');
    await relate(a, await make('続き後'), 'sequel', '2026-01-03');
    await relate(a, await make('前'), 'prequel', '2026-01-04');
    await relate(a, await make('続き先'), 'sequel', '2026-01-02');
    expect((await detail(a)).relations.map((r: ContentRelationDto) => r.work?.title)).toEqual([
      '続き先',
      '続き後',
      '前',
      '関連'
    ]);
  });
});

describe('GET /contents/:id の nextWork', () => {
  it('手で付けた続きをシリーズの次の巻より優先する', async () => {
    const a = await make('1巻', { seriesId, volNumber: 1 });
    await make('2巻', { seriesId, volNumber: 2 });
    await relate(a, await make('手動の続き'), 'sequel');
    expect(nextTitle(await detail(a))).toBe('relation:手動の続き');
  });

  it('所持している続きを未所持より優先し、同順位は登録順', async () => {
    const a = await make('A');
    await relateExternal(a, '未所持', 'sequel', '2026-01-01');
    await relate(a, await make('後'), 'sequel', '2026-01-03');
    await relate(a, await make('先'), 'sequel', '2026-01-02');
    expect(nextTitle(await detail(a))).toBe('relation:先');
  });

  it('見える所持の続きが無ければ未所持の続き', async () => {
    const a = await make('A', { maturityRatingId: 'all' });
    await relate(a, await make('R18', { maturityRatingId: 'r18' }), 'sequel');
    await relateExternal(a, '未所持', 'sequel');
    expect(nextTitle(await detail(a, restricted))).toBe('relation:未所持');
  });

  it('見えない手動の続きは飛ばしてシリーズの次の見える巻を返す', async () => {
    const a = await make('1巻', { seriesId, volNumber: 1, maturityRatingId: 'all' });
    await make('2巻', { seriesId, volNumber: 2, maturityRatingId: 'r18' });
    await make('3巻', { seriesId, volNumber: 3, maturityRatingId: 'all' });
    await relate(a, await make('手動R18', { maturityRatingId: 'r18' }), 'sequel');
    expect(nextTitle(await detail(a, restricted))).toBe('series:3巻');
    expect(nextTitle(await detail(a))).toBe('relation:手動R18');
  });

  it('小数・飛び番の巻を順に辿り、未設定・削除・バリアントは数えない', async () => {
    const one = await make('1', { seriesId, volNumber: 1 });
    const half = await make('1.5', { seriesId, volNumber: 1.5 });
    await make('番号なし', { seriesId });
    await make('削除', { seriesId, volNumber: 2, deletedAt: new Date() });
    await make('版', { seriesId, volNumber: 3, parentContentId: one });
    await make('5', { seriesId, volNumber: 5 });
    expect(nextTitle(await detail(one))).toBe('series:1.5');
    expect(nextTitle(await detail(half))).toBe('series:5');
  });

  it('現在の巻番号が無ければ null', async () => {
    const a = await make('番号なし', { seriesId });
    await make('1巻', { seriesId, volNumber: 1 });
    expect((await detail(a)).nextWork).toBeNull();
  });

  it('同じ巻は発売日（未設定は後ろ）→ 題名の順', async () => {
    const a = await make('1巻', { seriesId, volNumber: 1 });
    await make('a未定', { seriesId, volNumber: 2 });
    await make('c新', { seriesId, volNumber: 2, releaseDate: new Date('2026-02-01') });
    await make('b古', { seriesId, volNumber: 2, releaseDate: new Date('2026-01-01') });
    expect(nextTitle(await detail(a))).toBe('series:b古');
  });

  it('11 巻目以降でも次の巻を返す', async () => {
    const ids: number[] = [];
    for (let v = 1; v <= 13; v += 1) ids.push(await make(`${v}巻`, { seriesId, volNumber: v }));
    expect(nextTitle(await detail(ids[11]))).toBe('series:13巻');
    expect((await detail(ids[12])).nextWork).toBeNull();
  });
});
