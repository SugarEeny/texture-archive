// @vitest-environment node
/**
 * GET / PUT / POST recompute /contents/:id/diff-groups のテスト。
 * - :id が本体でも子でも家族全体を同じ形で返す
 * - 未計算（status: 'none'）/ 計算済み（status: 'computed'）
 * - 論理削除された子のページは落ち、2ページ未満になったグループごと消える
 * - id が不正/存在しない場合のエラー
 * - PUT: merge（分割・家族横断の統合）/ remove、入力検証、未計算への PUT は 409
 * - POST recompute: 手動修正がある家族は discardEdits 無しで 409
 *
 * content / contentDiffGroupMember / contentFile を無条件 deleteMany するため
 * 専用 numbered DB（test166）を使う。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { createContentsDiffGroupsRouter } from './diffGroups';
import { persistDiffGroups } from '../../helpers/diffGroups/persistDiffGroups';
import { DIFF_GROUP_VERSION } from '../../helpers/diffGroups/diffGroupConstants';
import type { DiffGroup } from '../../helpers/diffGroups/types';
import { stubAuth } from '../../test/stubAuth';

const testDbPath = path.resolve(__dirname, '../../../prisma/test166.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createContentsDiffGroupsRouter(db, '/tmp/test-data'));

async function makeFamily(
  childLength = 2,
  rootLength = 3
): Promise<{ rootId: number; childId: number }> {
  const root = await db.content.create({
    data: { title: 'root', contentTypeId: 'manga', path: 'root/1' }
  });
  const child = await db.content.create({
    data: { title: 'diff pack', contentTypeId: 'manga', path: 'child/1', parentContentId: root.id }
  });
  await db.contentFile.create({
    data: { contentId: root.id, fileIndex: 0, fileName: 'content.cbz', length: rootLength }
  });
  await db.contentFile.create({
    data: { contentId: child.id, fileIndex: 0, fileName: 'content.cbz', length: childLength }
  });
  return { rootId: root.id, childId: child.id };
}

/** root page(n+1) と child page(n+1) が同じグループになる 2 グループぶんの DiffGroup[] */
function groupsFor(rootId: number, childId: number): DiffGroup[] {
  const page = (contentId: number, memberIndex: number, entryIndex: number) => ({
    contentId,
    memberIndex,
    fileIndex: 0,
    entryIndex,
    filePath: 'content.cbz',
    fileName: `${entryIndex + 1}.jpg`
  });
  return [
    { groupNo: 0, pages: [page(rootId, 0, 0), page(childId, 1, 0)] },
    { groupNo: 1, pages: [page(rootId, 0, 1), page(childId, 1, 1)] }
  ];
}

beforeEach(async () => {
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});

describe('GET /api/contents/:id/diff-groups', () => {
  it('未計算なら status: none / groups: [] を返す', async () => {
    const root = await db.content.create({
      data: { title: 'unc', contentTypeId: 'manga', path: 'unc/1' }
    });
    const res = await request(app).get(`/api/contents/${root.id}/diff-groups`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      rootContentId: root.id,
      status: 'none',
      version: null,
      computedAt: null,
      edited: false,
      memberContentIds: [root.id],
      groups: []
    });
  });

  it('計算済みならページ番号が1始まりで返る', async () => {
    const { rootId, childId } = await makeFamily();
    await persistDiffGroups(db, rootId, groupsFor(rootId, childId), 'computed');

    const res = await request(app).get(`/api/contents/${rootId}/diff-groups`);
    expect(res.status).toBe(200);
    expect(res.body.rootContentId).toBe(rootId);
    expect(res.body.status).toBe('computed');
    expect(res.body.version).toBe(DIFF_GROUP_VERSION);
    expect(typeof res.body.computedAt).toBe('string');
    expect(res.body.edited).toBe(false);
    expect(res.body.memberContentIds).toEqual([rootId, childId]);
    expect(res.body.groups).toEqual([
      {
        groupNo: 0,
        pages: [
          { contentId: rootId, page: 1 },
          { contentId: childId, page: 1 }
        ]
      },
      {
        groupNo: 1,
        pages: [
          { contentId: rootId, page: 2 },
          { contentId: childId, page: 2 }
        ]
      }
    ]);
  });

  it('子 id で GET しても本体と同じ rootContentId と同じ groups が返る', async () => {
    const { rootId, childId } = await makeFamily();
    await persistDiffGroups(db, rootId, groupsFor(rootId, childId), 'computed');

    const fromRoot = await request(app).get(`/api/contents/${rootId}/diff-groups`);
    const fromChild = await request(app).get(`/api/contents/${childId}/diff-groups`);
    expect(fromChild.status).toBe(200);
    expect(fromChild.body.rootContentId).toBe(rootId);
    expect(fromChild.body).toEqual(fromRoot.body);
  });

  it('論理削除した子のページが消え、1ページになったグループごと消える', async () => {
    const { rootId, childId } = await makeFamily();
    await persistDiffGroups(db, rootId, groupsFor(rootId, childId), 'computed');
    await db.content.update({ where: { id: childId }, data: { deletedAt: new Date() } });

    const res = await request(app).get(`/api/contents/${rootId}/diff-groups`);
    expect(res.status).toBe(200);
    expect(res.body.memberContentIds).toEqual([rootId]);
    expect(res.body.groups).toEqual([]);
  });

  it('edited が立ち、version / computedAt は据え置かれる', async () => {
    const { rootId, childId } = await makeFamily();
    await persistDiffGroups(db, rootId, groupsFor(rootId, childId), 'computed');
    const computed = await request(app).get(`/api/contents/${rootId}/diff-groups`);

    await persistDiffGroups(db, rootId, groupsFor(rootId, childId), 'edited');
    const edited = await request(app).get(`/api/contents/${rootId}/diff-groups`);

    expect(edited.status).toBe(200);
    expect(edited.body.edited).toBe(true);
    expect(edited.body.version).toBe(computed.body.version);
    expect(edited.body.computedAt).toBe(computed.body.computedAt);
  });

  it('存在しない id は 404', async () => {
    const res = await request(app).get('/api/contents/999999/diff-groups');
    expect(res.status).toBe(404);
  });

  it('不正な id は 400', async () => {
    const res = await request(app).get('/api/contents/abc/diff-groups');
    expect(res.status).toBe(400);
  });
});

describe('PUT /api/contents/:id/diff-groups', () => {
  it('merge で 4 ページのグループの一部を指定すると分割される', async () => {
    const root = await db.content.create({
      data: { title: 'root4', contentTypeId: 'manga', path: 'root4/1' }
    });
    await db.contentFile.create({
      data: { contentId: root.id, fileIndex: 0, fileName: 'content.cbz', length: 4 }
    });
    const page = (entryIndex: number) => ({
      contentId: root.id,
      memberIndex: 0,
      fileIndex: 0,
      entryIndex,
      filePath: 'content.cbz',
      fileName: null
    });
    await persistDiffGroups(
      db,
      root.id,
      [{ groupNo: 0, pages: [page(0), page(1), page(2), page(3)] }],
      'computed'
    );

    const res = await request(app)
      .put(`/api/contents/${root.id}/diff-groups`)
      .send({
        op: 'merge',
        pages: [
          { contentId: root.id, page: 3 },
          { contentId: root.id, page: 4 }
        ]
      });

    expect(res.status).toBe(200);
    expect(res.body.edited).toBe(true);
    expect(res.body.groups).toEqual([
      {
        groupNo: 0,
        pages: [
          { contentId: root.id, page: 1 },
          { contentId: root.id, page: 2 }
        ]
      },
      {
        groupNo: 1,
        pages: [
          { contentId: root.id, page: 3 },
          { contentId: root.id, page: 4 }
        ]
      }
    ]);
  });

  it('merge で家族をまたいで本体と子のページをまとめられる', async () => {
    const { rootId, childId } = await makeFamily();
    await persistDiffGroups(db, rootId, [], 'computed'); // 空のグループで「計算済み」にしておく

    const res = await request(app)
      .put(`/api/contents/${rootId}/diff-groups`)
      .send({
        op: 'merge',
        pages: [
          { contentId: rootId, page: 1 },
          { contentId: childId, page: 1 }
        ]
      });

    expect(res.status).toBe(200);
    expect(res.body.groups).toEqual([
      {
        groupNo: 0,
        pages: [
          { contentId: rootId, page: 1 },
          { contentId: childId, page: 1 }
        ]
      }
    ]);
  });

  it('remove で子のページだけ外れ、1ページになったグループは消える', async () => {
    const { rootId, childId } = await makeFamily();
    await persistDiffGroups(db, rootId, groupsFor(rootId, childId), 'computed');

    const res = await request(app)
      .put(`/api/contents/${rootId}/diff-groups`)
      .send({ op: 'remove', pages: [{ contentId: childId, page: 1 }] });

    expect(res.status).toBe(200);
    expect(res.body.groups).toEqual([
      {
        groupNo: 0,
        pages: [
          { contentId: rootId, page: 2 },
          { contentId: childId, page: 2 }
        ]
      }
    ]);
  });

  it('応答の groupNo は 0 から再採番される（途中のグループが消えても詰まる）', async () => {
    const { rootId, childId } = await makeFamily(3, 3); // 子も3ページに揃える
    const page = (contentId: number, memberIndex: number, entryIndex: number) => ({
      contentId,
      memberIndex,
      fileIndex: 0,
      entryIndex,
      filePath: 'content.cbz',
      fileName: null
    });
    await persistDiffGroups(
      db,
      rootId,
      [
        { groupNo: 0, pages: [page(rootId, 0, 0), page(childId, 1, 0)] },
        { groupNo: 1, pages: [page(rootId, 0, 1), page(childId, 1, 1)] },
        { groupNo: 2, pages: [page(rootId, 0, 2), page(childId, 1, 2)] }
      ],
      'computed'
    );

    const res = await request(app)
      .put(`/api/contents/${rootId}/diff-groups`)
      .send({ op: 'remove', pages: [{ contentId: childId, page: 2 }] }); // groupNo 1 が解散する

    expect(res.status).toBe(200);
    expect(res.body.groups.map((g: { groupNo: number }) => g.groupNo)).toEqual([0, 1]);
    expect(res.body.groups[0].pages).toEqual([
      { contentId: rootId, page: 1 },
      { contentId: childId, page: 1 }
    ]);
    expect(res.body.groups[1].pages).toEqual([
      { contentId: rootId, page: 3 },
      { contentId: childId, page: 3 }
    ]);
  });

  it('家族外の contentId は 400', async () => {
    const { rootId } = await makeFamily();
    await persistDiffGroups(db, rootId, [], 'computed');
    const outsider = await db.content.create({
      data: { title: 'outsider', contentTypeId: 'manga', path: 'outsider/1' }
    });

    const res = await request(app)
      .put(`/api/contents/${rootId}/diff-groups`)
      .send({ op: 'remove', pages: [{ contentId: outsider.id, page: 1 }] });
    expect(res.status).toBe(400);
  });

  it('範囲外の page は 400', async () => {
    const { rootId } = await makeFamily();
    await persistDiffGroups(db, rootId, [], 'computed');

    const res = await request(app)
      .put(`/api/contents/${rootId}/diff-groups`)
      .send({ op: 'merge', pages: [{ contentId: rootId, page: 999 }] });
    expect(res.status).toBe(400);
  });

  it('.strict() で余計なキーがあると 400', async () => {
    const { rootId } = await makeFamily();
    await persistDiffGroups(db, rootId, [], 'computed');

    const res = await request(app)
      .put(`/api/contents/${rootId}/diff-groups`)
      .send({ op: 'merge', pages: [{ contentId: rootId, page: 1 }], foo: 'bar' });
    expect(res.status).toBe(400);
  });

  it('op が不正な値だと 400', async () => {
    const { rootId } = await makeFamily();
    await persistDiffGroups(db, rootId, [], 'computed');

    const res = await request(app)
      .put(`/api/contents/${rootId}/diff-groups`)
      .send({ op: 'split', pages: [{ contentId: rootId, page: 1 }] });
    expect(res.status).toBe(400);
  });

  it('未計算の家族への PUT は 409', async () => {
    const root = await db.content.create({
      data: { title: 'unc-put', contentTypeId: 'manga', path: 'unc-put/1' }
    });
    await db.contentFile.create({
      data: { contentId: root.id, fileIndex: 0, fileName: 'content.cbz', length: 2 }
    });

    const res = await request(app)
      .put(`/api/contents/${root.id}/diff-groups`)
      .send({
        op: 'merge',
        pages: [
          { contentId: root.id, page: 1 },
          { contentId: root.id, page: 2 }
        ]
      });
    expect(res.status).toBe(409);
  });
});

describe('POST /api/contents/:id/diff-groups/recompute', () => {
  it('未計算の家族を再計算すると status: computed になる（ImageMeta が無ければ0グループ）', async () => {
    const root = await db.content.create({
      data: { title: 'recompute-fresh', contentTypeId: 'manga', path: 'recompute-fresh/1' }
    });

    const res = await request(app).post(`/api/contents/${root.id}/diff-groups/recompute`).send({});
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('computed');
    expect(res.body.version).toBe(DIFF_GROUP_VERSION);
    expect(res.body.groups).toEqual([]);
    expect(res.body.pageCount).toBe(0);
    expect(typeof res.body.truncated).toBe('boolean');
    expect(typeof res.body.candidatePairs).toBe('number');
    expect(typeof res.body.decodedPages).toBe('number');
  });

  it('手動修正済みの家族は discardEdits 無しでは 409', async () => {
    const { rootId } = await makeFamily();
    await persistDiffGroups(db, rootId, [], 'computed');
    await persistDiffGroups(db, rootId, [], 'edited');

    const res = await request(app).post(`/api/contents/${rootId}/diff-groups/recompute`).send({});
    expect(res.status).toBe(409);
  });

  it('discardEdits: true なら再計算され edited: false に戻る', async () => {
    const { rootId } = await makeFamily();
    await persistDiffGroups(db, rootId, [], 'computed');
    await persistDiffGroups(db, rootId, [], 'edited');

    const res = await request(app)
      .post(`/api/contents/${rootId}/diff-groups/recompute`)
      .send({ discardEdits: true });
    expect(res.status).toBe(200);
    expect(res.body.edited).toBe(false);
  });

  it('存在しない id は 404', async () => {
    const res = await request(app).post('/api/contents/999999/diff-groups/recompute').send({});
    expect(res.status).toBe(404);
  });

  it('body に余計なキーがあると 400', async () => {
    const root = await db.content.create({
      data: { title: 'recompute-bad', contentTypeId: 'manga', path: 'recompute-bad/1' }
    });
    const res = await request(app)
      .post(`/api/contents/${root.id}/diff-groups/recompute`)
      .send({ foo: 'bar' });
    expect(res.status).toBe(400);
  });
});
