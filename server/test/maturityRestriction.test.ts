// @vitest-environment node
/**
 * 視聴制限（MaturityRating）が全経路で効いていることの縦断検証。
 *
 * 制限は「単品ガード（/contents/:id・/media/:id/thumbnail）」と
 * 「where フラグメント（集合を返す経路）」の2層で強制する。1箇所でも漏れると
 * 制限が意味を失うため、経路ごとの単体テストではなくここで横断的に固定する。
 *
 * 新しく「作品を返す GET 経路」を足したら、**必ずこのファイルにケースを足すこと**。
 *
 * 意識的に対象外としているもの（作品そのものは返らず件数のみ露出する）:
 *   - GET /api/platforms の _count.contents
 *   - GET /api/tags / /api/tag-suggestions の _count.contentTagAssignments
 *   - GET /api/series の _count.contents
 *   これらは「制限作品を含む件数」が見えるが、タイトル・サムネ・本文は返らない。
 *   件数まで隠す必要が出たら _count.select.where で絞ること。
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { createContentsRouter } from '../routes/contents';
import { createCreatorsRouter } from '../routes/creators';
import { createPublishersRouter } from '../routes/publishers';
import { createSeriesRouter } from '../routes/series';
import { createMediaRouter } from '../routes/media';
import { createTagsRouter } from '../routes/tags';
import { createPlaylistsRouter } from '../routes/playlists';
import { createCarryoverCandidatesRouter } from '../routes/carryoverCandidates';
import { createRelationUrlMatchesRouter } from '../routes/relationUrlMatches';
import { resetTitleIndexCacheForTest } from '../helpers/titleCarryover/titleIndexCache';
import { toOwnedColumns } from '../helpers/contentRelations/relationPair';
import { persistDiffGroups } from '../helpers/diffGroups/persistDiffGroups';
import type { DiffGroup } from '../helpers/diffGroups/types';
import { createAccessScope, createContentAccessGuard } from '../middleware/accessScope';
import { resetAccessScopeCacheForTest } from '../middleware/accessScope';
import { createApiKeyAuth, resetApiKeyCacheForTest } from '../middleware/apiKeyAuth';
import { createApiScopeGuard } from '../middleware/apiScopeGuard';
import { generateApiKeyToken } from '../helpers/apiKeyToken';
import { serializeScopes } from '../helpers/apiScopes';
import { errorHandler } from '../middleware/errorHandler';
import { stubAuth, ensureTestUser } from './stubAuth';

const testDbPath = path.resolve(__dirname, '../../prisma/test36.db');
const db = createDb(`file:${testDbPath}`);
const dataDir = path.resolve(__dirname, '../../data');

const RESTRICTED = 'mr-restricted';
const ADMIN = 'mr-admin';

let allId: number;
let r18Id: number;
let unratedId: number;
let seriesId: number;
let creatorId: number;
let publisherId: number;
let tagId: number;

// index.ts と同じ順序で middleware を積む
const buildApp = (userId: string, role: string) => {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ id: userId, username: userId, role }));
  // stubAuth の固定 scope ではなく実 DB から scope を組み立てる（本番と同じ経路）
  app.use('/api', (req, _res, next) => {
    delete req.scope;
    next();
  });
  app.use('/api', createAccessScope(db));
  app.use('/api/contents/:id', createContentAccessGuard(db));
  app.use('/api/media/:id/thumbnail', createContentAccessGuard(db));
  app.use('/api', createContentsRouter(db, dataDir));
  app.use('/api', createCreatorsRouter(db, dataDir));
  app.use('/api', createPublishersRouter(db, dataDir));
  app.use('/api', createSeriesRouter(db));
  app.use('/api', createMediaRouter(db, dataDir));
  app.use('/api', createTagsRouter(db, dataDir));
  app.use('/api', createCarryoverCandidatesRouter(db));
  app.use('/api', createRelationUrlMatchesRouter(db));
  app.use('/api', createPlaylistsRouter(db));
  app.use(errorHandler);
  return app;
};

let restrictedApp: express.Application;
let adminApp: express.Application;

beforeAll(async () => {
  resetAccessScopeCacheForTest();
  await db.userMaturityAllow.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  await db.tag.deleteMany();
  await db.creator.deleteMany();
  await db.publisher.deleteMany();
  await db.series.deleteMany();
  await db.user.deleteMany();

  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'manga' },
    update: {}
  });
  for (const [id, name] of [
    ['all', '全年齢'],
    ['r18', 'R18']
  ]) {
    await db.maturityRating.upsert({ where: { id }, create: { id, name }, update: {} });
  }

  await ensureTestUser(db, RESTRICTED, 'user');
  await ensureTestUser(db, ADMIN, 'admin');
  await db.userMaturityAllow.create({ data: { userId: RESTRICTED, maturityRatingId: 'all' } });

  const series = await db.series.create({ data: { title: '同一シリーズ' } });
  seriesId = series.id;
  const creator = await db.creator.create({ data: { name: '同一作者' } });
  creatorId = creator.id;
  const publisher = await db.publisher.create({ data: { name: '同一出版社' } });
  publisherId = publisher.id;

  // 3作品とも同じシリーズ・作者・出版社に属させ、関連系の経路を確実に通す
  const mk = async (title: string, maturityRatingId: string | null) => {
    const c = await db.content.create({
      data: {
        title,
        contentTypeId: 'manga',
        maturityRatingId,
        seriesId,
        thumbnailPath: 'dummy.webp'
      }
    });
    await db.contentCreatorAssignment.create({
      data: { contentId: c.id, creatorId, creatorTypeId: 'author' }
    });
    await db.contentPurchase.create({ data: { contentId: c.id, publisherId } });
    return c.id;
  };
  await db.creatorType.upsert({
    where: { id: 'author' },
    create: { id: 'author', name: '著者' },
    update: {}
  });
  allId = await mk('全年齢作品', 'all');
  r18Id = await mk('R18作品', 'r18');
  unratedId = await mk('未設定作品', null);

  // 3作品すべてに同じタグを付け、タグ画面の集計・候補に制限作品が混ざらないかを見る
  const tag = await db.tag.create({ data: { title: '同一タグ' } });
  tagId = tag.id;
  await db.contentTagAssignment.createMany({
    data: [allId, r18Id, unratedId].map((contentId) => ({ contentId, tagId }))
  });

  restrictedApp = buildApp(RESTRICTED, 'user');
  adminApp = buildApp(ADMIN, 'admin');
});

afterAll(async () => {
  resetAccessScopeCacheForTest();
  await db.userMaturityAllow.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  await db.tag.deleteMany();
  await db.creator.deleteMany();
  await db.publisher.deleteMany();
  await db.series.deleteMany();
  await db.user.deleteMany();
});

/** レスポンス JSON 全体を文字列化して、制限作品のタイトルが混ざっていないか見る */
const bodyText = (body: unknown) => JSON.stringify(body);

describe('制限ユーザーに R18 / 未設定作品が現れない', () => {
  it('一覧 GET /api/contents', async () => {
    const res = await request(restrictedApp).get('/api/contents?pageSize=100');
    expect(res.status).toBe(200);
    expect(bodyText(res.body)).toContain('全年齢作品');
    expect(bodyText(res.body)).not.toContain('R18作品');
    expect(bodyText(res.body)).not.toContain('未設定作品');
  });

  it('一覧のカードのバリアント切替（variantGroup）に制限対象の子が現れない', async () => {
    const root = await db.content.create({
      data: { title: 'バリアント本体', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    const child = await db.content.create({
      data: {
        title: 'バリアント子R18',
        contentTypeId: 'manga',
        maturityRatingId: 'r18',
        parentContentId: root.id
      }
    });
    try {
      const res = await request(restrictedApp).get('/api/contents?pageSize=100');
      expect(res.status).toBe(200);
      expect(bodyText(res.body)).toContain('バリアント本体');
      expect(bodyText(res.body)).not.toContain('バリアント子R18');
    } finally {
      await db.content.delete({ where: { id: child.id } });
      await db.content.delete({ where: { id: root.id } });
    }
  });

  it('件数 GET /api/contents/count', async () => {
    const res = await request(restrictedApp).get('/api/contents/count');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
  });

  // ユーザーが mr パラメータで R18 を明示指定しても強制条件が勝つ
  it('mr パラメータで制限を迂回できない', async () => {
    const res = await request(restrictedApp).get('/api/contents?mr=r18&pageSize=100');
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(0);
  });

  // buildScopeFilter が where.OR をトップレベル代入するため、AND へ積んでいないと消える
  it('creatorId 指定と併用しても制限が消えない', async () => {
    const res = await request(restrictedApp).get(
      `/api/contents?creatorId=${creatorId}&pageSize=100`
    );
    expect(res.status).toBe(200);
    expect(bodyText(res.body)).not.toContain('R18作品');
  });

  it('進捗フィルタと併用しても制限が消えない', async () => {
    const res = await request(restrictedApp).get('/api/contents?progress=none&pageSize=100');
    expect(res.status).toBe(200);
    expect(bodyText(res.body)).not.toContain('R18作品');
  });

  it('詳細 GET /api/contents/:id は 404（403 だと存在が漏れる）', async () => {
    expect((await request(restrictedApp).get(`/api/contents/${r18Id}`)).status).toBe(404);
    expect((await request(restrictedApp).get(`/api/contents/${unratedId}`)).status).toBe(404);
    expect((await request(restrictedApp).get(`/api/contents/${allId}`)).status).toBe(200);
  });

  it('関連シリーズに制限作品が現れない', async () => {
    const res = await request(restrictedApp).get(`/api/contents/${allId}`);
    expect(res.status).toBe(200);
    expect(bodyText(res.body.relatedSeries)).not.toContain('R18作品');
    expect(bodyText(res.body.relatedSeries)).not.toContain('未設定作品');
  });

  it('詳細の relations / nextWork に制限作品が現れない', async () => {
    const rows = await Promise.all(
      [r18Id, unratedId].map((id) =>
        db.contentRelation.create({ data: toOwnedColumns(allId, id, 'sequel') })
      )
    );
    // 次の巻の導出でも見えない巻を飛ばす（見える巻が無いので null）
    await db.content.update({ where: { id: allId }, data: { volNumber: 1 } });
    await db.content.update({ where: { id: r18Id }, data: { volNumber: 2 } });
    try {
      const res = await request(restrictedApp).get(`/api/contents/${allId}`);
      expect(res.status).toBe(200);
      expect(res.body.relations).toEqual([]);
      expect(res.body.nextWork).toBeNull();
    } finally {
      await db.contentRelation.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
      await db.content.updateMany({
        where: { id: { in: [allId, r18Id] } },
        data: { volNumber: null }
      });
    }
  });

  it('関連付けの URL 一致 GET /api/relation-url-matches に制限作品が現れない', async () => {
    const url = 'https://example.com/restricted';
    await db.content.updateMany({
      where: { id: { in: [allId, r18Id, unratedId] } },
      data: { url }
    });
    try {
      const res = await request(restrictedApp).get('/api/relation-url-matches').query({ url });
      expect(res.body.matches.map((m: { id: number }) => m.id)).toEqual([allId]);
    } finally {
      await db.content.updateMany({
        where: { id: { in: [allId, r18Id, unratedId] } },
        data: { url: null }
      });
    }
  });

  it('補完リストに制限作品が現れない', async () => {
    const res = await request(restrictedApp).get(`/api/contents/${allId}/completion-lists`);
    expect(res.status).toBe(200);
    expect(bodyText(res.body)).not.toContain('R18作品');
    expect(bodyText(res.body)).not.toContain('未設定作品');
  });

  /**
   * 差分グループ GET は家族（本体 + 子バリアント）単位で返す。制限ユーザーには
   * 見えない子（R18）のページが落ち、2ページ未満になったグループごと消えることを確かめる。
   */
  it('差分グループに制限対象の子のページが現れず、1ページになったグループごと消える', async () => {
    const dgRoot = await db.content.create({
      data: { title: '差分本体', contentTypeId: 'manga', path: 'dg/root', maturityRatingId: 'all' }
    });
    const dgChild = await db.content.create({
      data: {
        title: '差分子R18',
        contentTypeId: 'manga',
        path: 'dg/child',
        maturityRatingId: 'r18',
        parentContentId: dgRoot.id
      }
    });
    try {
      await db.contentFile.create({
        data: { contentId: dgRoot.id, fileIndex: 0, fileName: 'content.cbz', length: 1 }
      });
      await db.contentFile.create({
        data: { contentId: dgChild.id, fileIndex: 0, fileName: 'content.cbz', length: 1 }
      });
      const page = (contentId: number, memberIndex: number) => ({
        contentId,
        memberIndex,
        fileIndex: 0,
        entryIndex: 0,
        filePath: 'content.cbz',
        fileName: '1.jpg'
      });
      const groups: DiffGroup[] = [
        { groupNo: 0, pages: [page(dgRoot.id, 0), page(dgChild.id, 1)] }
      ];
      await persistDiffGroups(db, dgRoot.id, groups, 'computed');

      const res = await request(restrictedApp).get(`/api/contents/${dgRoot.id}/diff-groups`);
      expect(res.status).toBe(200);
      expect(res.body.memberContentIds).toEqual([dgRoot.id]);
      expect(res.body.groups).toEqual([]);

      const adminRes = await request(adminApp).get(`/api/contents/${dgRoot.id}/diff-groups`);
      expect(adminRes.body.memberContentIds).toEqual([dgRoot.id, dgChild.id]);
      expect(adminRes.body.groups).toHaveLength(1);
    } finally {
      await db.content.deleteMany({ where: { id: { in: [dgRoot.id, dgChild.id] } } });
    }
  });

  /**
   * 共有プレイリストは他人が開くので、作品は**閲覧者の権限で解決**しなければならない。
   * 所有者の権限で代理実行すると、共有経由でレーティング制限が漏れる。
   * items（並び）は残るが contents（作品情報）には出ない ＝ クライアントは欠番として描ける。
   */
  it('共有プレイリストの中身に制限作品が現れない', async () => {
    const pl = await db.playlist.create({
      data: { userId: ADMIN, name: '共有', isShared: true }
    });
    try {
      await db.playlistItem.createMany({
        data: [
          { playlistId: pl.id, contentId: allId, fileIndex: 0, position: 0 },
          { playlistId: pl.id, contentId: r18Id, fileIndex: 0, position: 1 },
          { playlistId: pl.id, contentId: unratedId, fileIndex: 0, position: 2 }
        ]
      });

      const res = await request(restrictedApp).get(`/api/playlists/${pl.id}`);
      expect(res.status).toBe(200);
      // 並びは3件ぶん見えるが、作品情報は許可されたものだけ
      expect(res.body.items).toHaveLength(3);
      expect(bodyText(res.body.contents)).not.toContain('R18作品');
      expect(bodyText(res.body.contents)).not.toContain('未設定作品');
      expect(bodyText(res.body.contents)).toContain('全年齢作品');
    } finally {
      await db.playlist.delete({ where: { id: pl.id } });
    }
  });

  it('サムネイル配信 /api/media/:id/thumbnail が 404', async () => {
    expect((await request(restrictedApp).get(`/api/media/${r18Id}/thumbnail`)).status).toBe(404);
  });

  it('ページ画像など :id 配下のネストした経路も 404', async () => {
    expect((await request(restrictedApp).get(`/api/contents/${r18Id}/page/1`)).status).toBe(404);
    expect((await request(restrictedApp).get(`/api/contents/${r18Id}/bookmarks`)).status).toBe(404);
    expect((await request(restrictedApp).get(`/api/contents/${r18Id}/page-metas`)).status).toBe(
      404
    );
    // 動画のコマ（ブックマークリストのサムネに使う）もガードの内側。このアプリは動画のルートを
    // 積んでいないので、404 がガード由来（JSON の本文）で「ルートが無い」404 ではないことまで見る
    const frame = await request(restrictedApp).get(`/api/contents/${r18Id}/video/frame?t=0`);
    expect(frame.status).toBe(404);
    expect(frame.body.error).toBe('Content not found');
  });

  // 作品を返す GET は contents/ 配下だけではない。ここは tags.ts にあるため
  // 実装時に見落とし、制限ユーザーへ R18 のタイトルと id が返っていた
  it('本体の編集でバリアントの視聴制限を厳しくすると、直接の URL でもすぐ 404 になる', async () => {
    const variant = await db.content.create({
      data: {
        title: '後から制限するバリアント',
        contentTypeId: 'manga',
        maturityRatingId: 'all',
        parentContentId: allId
      }
    });
    try {
      // 先に 1 度開いて、単品ガードに古いレーティングを覚えさせる
      const before = await request(restrictedApp).get(`/api/contents/${variant.id}`);
      expect(before.status).toBe(200);

      const update = await request(adminApp)
        .put(`/api/contents/${allId}`)
        .send({ variantUpdates: [{ id: variant.id, maturityRatingId: 'r18' }] });
      expect(update.status).toBe(200);

      const after = await request(restrictedApp).get(`/api/contents/${variant.id}`);
      expect(after.status).toBe(404);
    } finally {
      await db.content.delete({ where: { id: variant.id } });
    }
  });

  it('検索サジェスト GET /api/search-suggestions に制限作品が現れない', async () => {
    const res = await request(restrictedApp).get('/api/search-suggestions?q=作品');
    expect(res.status).toBe(200);
    expect(bodyText(res.body.contents)).toContain('全年齢作品');
    expect(bodyText(res.body.contents)).not.toContain('R18作品');
    expect(bodyText(res.body.contents)).not.toContain('未設定作品');
  });

  // 引き継ぎ候補も「作品を返す GET」。索引はプロセス内キャッシュなので、
  // 制限を掛けた後の結果を載せると全ユーザーに漏れる（適用はリクエストごと）
  it('引き継ぎ候補 GET /api/carryover-candidates に制限作品が現れない', async () => {
    resetTitleIndexCacheForTest();
    const restricted = await request(restrictedApp).get(
      `/api/carryover-candidates?title=${encodeURIComponent('R18作品 2巻')}`
    );
    expect(restricted.status).toBe(200);
    expect(bodyText(restricted.body.candidates)).not.toContain('R18作品');

    // admin には出ることを確かめ、そもそも候補が0件で通っていないことを固定する
    const admin = await request(adminApp).get(
      `/api/carryover-candidates?title=${encodeURIComponent('R18作品 2巻')}`
    );
    expect(bodyText(admin.body.candidates)).toContain('R18作品');
  });

  it('クリエイター overview / profile の作品数に含まれない', async () => {
    const overview = await request(restrictedApp).get('/api/creators/overview');
    expect(overview.status).toBe(200);
    expect(overview.body[0]?.contentCount).toBe(1);

    const profile = await request(restrictedApp).get(`/api/creators/${creatorId}/profile`);
    expect(profile.status).toBe(200);
    expect(profile.body.totalCount).toBe(1);
  });

  it('出版社 overview / profile の作品数に含まれない', async () => {
    const overview = await request(restrictedApp).get('/api/publishers/overview');
    expect(overview.status).toBe(200);
    expect(overview.body[0]?.contentCount).toBe(1);

    const profile = await request(restrictedApp).get(`/api/publishers/${publisherId}/profile`);
    expect(profile.status).toBe(200);
    expect(profile.body.totalCount).toBe(1);
  });

  it('シリーズ overview / profile の作品数に含まれない', async () => {
    const overview = await request(restrictedApp).get('/api/series/overview');
    expect(overview.status).toBe(200);
    const item = overview.body.find((s: { id: number }) => s.id === seriesId);
    expect(item?.contentCount).toBe(1);
    // 代表サムネにも制限作品が混ざらない
    expect(item?.thumbnails).toHaveLength(1);

    const profile = await request(restrictedApp).get(`/api/series/${seriesId}/profile`);
    expect(profile.status).toBe(200);
    expect(profile.body.totalCount).toBe(1);
  });

  it('タグ overview / profile / 画像候補に制限作品が現れない', async () => {
    const overview = await request(restrictedApp).get('/api/tags/overview');
    expect(overview.status).toBe(200);
    const item = overview.body.find((t: { id: number }) => t.id === tagId);
    expect(item?.contentCount).toBe(1);
    // 代表サムネにも制限作品が混ざらない
    expect(item?.thumbnails).toHaveLength(1);

    const profile = await request(restrictedApp).get(`/api/tags/${tagId}/profile`);
    expect(profile.status).toBe(200);
    expect(profile.body.totalCount).toBe(1);

    const candidates = await request(restrictedApp).get(`/api/tags/${tagId}/icon-candidates`);
    expect(candidates.status).toBe(200);
    expect(candidates.body.total).toBe(1);
    expect(bodyText(candidates.body)).not.toContain('R18作品');

    // admin には全件見えることで、0 件で通っていないことを固定する
    const admin = await request(adminApp).get(`/api/tags/${tagId}/icon-candidates`);
    expect(admin.body.total).toBe(3);
  });

  it('制限作品からのタグ画像コピーは作品が無いものとして 404', async () => {
    const res = await request(restrictedApp)
      .post(`/api/tags/${tagId}/icon/from-content`)
      .send({ contentId: r18Id });
    expect(res.status).toBe(404);
  });

  it('シリーズスコープの作品一覧に制限作品が現れない', async () => {
    const res = await request(restrictedApp).get(`/api/contents?seriesId=${seriesId}`);
    expect(res.status).toBe(200);
    expect(res.body.totalCount).toBe(1);
  });
});

describe('ボディで id 集合を受ける経路', () => {
  // /contents/batch-delete は非数値セグメントなので単品ガードを構造的にすり抜ける。
  // 現状は writeGuard により admin 限定だが、ハンドラ内でも可視 id に絞ることで
  // 書き込み権限モデルが変わった時に穴が開かないようにしている
  it('batch-delete は制限作品を対象にしない', async () => {
    const res = await request(restrictedApp)
      .post('/api/contents/batch-delete')
      .send({ ids: [r18Id, unratedId] });
    expect(res.status).toBe(200);

    const r18 = await db.content.findUnique({ where: { id: r18Id } });
    const unrated = await db.content.findUnique({ where: { id: unratedId } });
    expect(r18?.deletedAt).toBeNull();
    expect(unrated?.deletedAt).toBeNull();
  });
});

describe('allowUnratedContent', () => {
  it('true にすると未設定作品だけ見えるようになる（R18 は見えないまま）', async () => {
    await db.user.update({ where: { id: RESTRICTED }, data: { allowUnratedContent: true } });
    resetAccessScopeCacheForTest();

    const res = await request(restrictedApp).get('/api/contents?pageSize=100');
    expect(bodyText(res.body)).toContain('未設定作品');
    expect(bodyText(res.body)).not.toContain('R18作品');
    expect((await request(restrictedApp).get(`/api/contents/${unratedId}`)).status).toBe(200);
    expect((await request(restrictedApp).get(`/api/contents/${r18Id}`)).status).toBe(404);

    await db.user.update({ where: { id: RESTRICTED }, data: { allowUnratedContent: false } });
    resetAccessScopeCacheForTest();
  });
});

describe('admin は制限を受けない', () => {
  it('全作品が見える', async () => {
    const res = await request(adminApp).get('/api/contents?pageSize=100');
    expect(res.status).toBe(200);
    expect(bodyText(res.body)).toContain('R18作品');
    expect(bodyText(res.body)).toContain('未設定作品');
    expect((await request(adminApp).get(`/api/contents/${r18Id}`)).status).toBe(200);
  });
});

// ────────────────────────────────────────────
// 購入情報の admin 限定（段階4）
// ────────────────────────────────────────────

describe('購入情報は admin にだけ返る', () => {
  beforeAll(async () => {
    await db.priceRecord.deleteMany();
    await db.priceRecord.create({
      data: {
        contentId: allId,
        priceType: 'paid',
        price: 1980,
        currency: 'JPY',
        acquiredAt: new Date('2024-06-01T00:00:00Z')
      }
    });
  });

  it('一覧: 制限ユーザーには金額が返らない（キーは残る）', async () => {
    const res = await request(restrictedApp).get('/api/contents?pageSize=100');
    const item = res.body.items.find((i: { id: number }) => i.id === allId);
    expect(item).toBeDefined();
    expect(item.price).toBeNull();
    expect(item.purchaseDate).toBeNull();
    expect('price' in item).toBe(true);
  });

  it('一覧: admin には金額が返る', async () => {
    const res = await request(adminApp).get('/api/contents?pageSize=100');
    const item = res.body.items.find((i: { id: number }) => i.id === allId);
    expect(item.price).toBeCloseTo(1980);
  });

  it('詳細: 制限ユーザーには priceRecords が空配列', async () => {
    const res = await request(restrictedApp).get(`/api/contents/${allId}`);
    expect(res.status).toBe(200);
    expect(res.body.priceRecords).toEqual([]);
  });

  it('詳細: admin には priceRecords が返る', async () => {
    const res = await request(adminApp).get(`/api/contents/${allId}`);
    expect(res.body.priceRecords).toHaveLength(1);
  });

  // 金額を返さなくても pmin/pmax の二分探索で購入額を推測できる
  it('価格フィルタは非 admin では無視される', async () => {
    const cheap = await request(restrictedApp).get('/api/contents?pmin=999999&pageSize=100');
    // 条件が無視されるので絞り込まれない
    expect(cheap.body.items.length).toBeGreaterThan(0);

    const forAdmin = await request(adminApp).get('/api/contents?pmin=999999&pageSize=100');
    expect(forAdmin.body.items).toHaveLength(0);
  });
});

/**
 * API キー経由でも視聴制限が効くこと。
 *
 * `createAccessScope` は `req.user.id` から制限を組み立てるので、
 * `createApiKeyAuth` がキーの**持ち主**を載せている限り自動的に継承される。
 * ここが崩れると「制限ユーザーがキーを1本発行するだけで制限を回避できる」ため、
 * 合成が実際に効いていることを実スタックで固定する。
 */
describe('API キー経由の視聴制限', () => {
  let restrictedKeyApp: express.Application;
  let token: string;

  beforeAll(async () => {
    const { token: raw, tokenHash, prefix } = generateApiKeyToken();
    token = raw;
    await db.apiKey.deleteMany({ where: { userId: RESTRICTED } });
    await db.apiKey.create({
      data: {
        userId: RESTRICTED,
        name: 'restricted key',
        tokenHash,
        prefix,
        // 制限ユーザー本人よりも広いスコープを敢えて付ける。
        // スコープを広げても視聴制限は緩まないことを示すため
        scopes: serializeScopes(['contents:read', 'files:read', 'media:read'])
      }
    });
    resetApiKeyCacheForTest();
    resetAccessScopeCacheForTest();

    const app = express();
    app.use(express.json());
    app.use('/api', createApiKeyAuth(db));
    app.use('/api', createApiScopeGuard());
    app.use('/api', createAccessScope(db));
    app.use('/api/contents/:id', createContentAccessGuard(db));
    app.use('/api/media/:id/thumbnail', createContentAccessGuard(db));
    app.use('/api', createContentsRouter(db, dataDir));
    app.use('/api', createMediaRouter(db, dataDir));
    app.use(errorHandler);
    restrictedKeyApp = app;
  });

  const withKey = (p: string) =>
    request(restrictedKeyApp).get(p).set('Authorization', `Bearer ${token}`);

  it('単品: 許可レーティングの作品は見える', async () => {
    expect((await withKey(`/api/contents/${allId}`)).status).toBe(200);
  });

  it('単品: 制限対象は 404（存在を漏らさない）', async () => {
    expect((await withKey(`/api/contents/${r18Id}`)).status).toBe(404);
    expect((await withKey(`/api/contents/${unratedId}`)).status).toBe(404);
  });

  it('一覧: 制限対象は含まれない', async () => {
    const res = await withKey('/api/contents?pageSize=100');
    const ids = res.body.items.map((c: { id: number }) => c.id);
    expect(ids).toContain(allId);
    expect(ids).not.toContain(r18Id);
    expect(ids).not.toContain(unratedId);
  });

  it('サムネイル: 制限対象は 404', async () => {
    expect((await withKey(`/api/media/${r18Id}/thumbnail`)).status).toBe(404);
  });
});
