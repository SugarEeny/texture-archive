// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { DIFF_GROUP_VERSION } from './diffGroupConstants';
import {
  loadDiffGroupScanCandidates,
  selectDiffGroupScanTargets,
  countDiffGroupScan,
  type DiffGroupScanCandidate
} from './diffGroupTargets';

// content を無条件 deleteMany するため専用 numbered DB（test167）
const testDbPath = path.resolve(__dirname, '../../../prisma/test167.db');
const db = createDb(`file:${testDbPath}`);

beforeEach(async () => {
  // fileSourceContentId は Restrict FK。deleteMany が自己参照に引っかからないよう先に切る
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'cg' },
    create: { id: 'cg', name: 'CG集' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'video' },
    create: { id: 'video', name: '動画' },
    update: {}
  });
});

afterAll(async () => {
  await db.$disconnect();
});

describe('loadDiffGroupScanCandidates', () => {
  it('未計算の CG集 本体は候補に入る', async () => {
    const root = await db.content.create({
      data: { title: 'root', contentTypeId: 'cg', path: 'contents/cg/root' }
    });

    const candidates = await loadDiffGroupScanCandidates(db);
    expect(candidates).toEqual([{ rootId: root.id, title: 'root', edited: false, memberCount: 1 }]);
  });

  it('論理削除された本体は入らない', async () => {
    await db.content.create({
      data: {
        title: 'deleted-root',
        contentTypeId: 'cg',
        path: 'contents/cg/deleted',
        deletedAt: new Date()
      }
    });

    expect(await loadDiffGroupScanCandidates(db)).toEqual([]);
  });

  it('path が null の本体だけの家族は入らない', async () => {
    await db.content.create({ data: { title: 'no-path', contentTypeId: 'cg', path: null } });

    expect(await loadDiffGroupScanCandidates(db)).toEqual([]);
  });

  it('借り手だけの家族は入らない', async () => {
    const lender = await db.content.create({
      data: { title: 'lender', contentTypeId: 'cg', path: 'contents/cg/lender' }
    });
    const borrowerRoot = await db.content.create({
      data: {
        title: 'borrower-root',
        contentTypeId: 'cg',
        path: 'contents/cg/borrower',
        fileSourceContentId: lender.id
      }
    });

    const candidates = await loadDiffGroupScanCandidates(db);
    const rootIds = candidates.map((c) => c.rootId);
    expect(rootIds).toContain(lender.id); // lender 自身は独立した家族として候補に入る
    expect(rootIds).not.toContain(borrowerRoot.id);
  });

  it('本体が video で子が cg（path あり）の家族は入る', async () => {
    const root = await db.content.create({ data: { title: 'video-root', contentTypeId: 'video' } });
    await db.content.create({
      data: {
        title: 'cg-child',
        contentTypeId: 'cg',
        path: 'contents/cg/child',
        parentContentId: root.id
      }
    });

    const candidates = await loadDiffGroupScanCandidates(db);
    expect(candidates).toEqual([
      { rootId: root.id, title: 'video-root', edited: false, memberCount: 2 }
    ]);
  });

  it('版が最新で updatedAt が古い家族は入らない', async () => {
    await db.content.create({
      data: {
        title: 'up-to-date',
        contentTypeId: 'cg',
        path: 'contents/cg/uptodate',
        diffGroupVersion: DIFF_GROUP_VERSION,
        diffGroupedAt: new Date(Date.now() + 60_000)
      }
    });

    expect(await loadDiffGroupScanCandidates(db)).toEqual([]);
  });

  it('子の updatedAt が本体の diffGroupedAt より新しければ版が最新でも入る', async () => {
    const root = await db.content.create({
      data: {
        title: 'stale-by-child',
        contentTypeId: 'cg',
        path: 'contents/cg/stale',
        diffGroupVersion: DIFF_GROUP_VERSION,
        diffGroupedAt: new Date(Date.now() - 60_000)
      }
    });
    // root 作成後に子を作る = 子の updatedAt は root.diffGroupedAt（過去）より新しい
    await db.content.create({
      data: { title: 'newer-child', contentTypeId: 'cg', parentContentId: root.id }
    });

    const candidates = await loadDiffGroupScanCandidates(db);
    expect(candidates.map((c) => c.rootId)).toEqual([root.id]);
  });

  // 保存（persistDiffGroups）自体が本体の updatedAt を diffGroupedAt の数 ms 後ろへ動かす。
  // 本体の updatedAt を見ると、計算した端から全家族が「要走査」に戻る（実機で発覚）
  it('本体の updatedAt が diffGroupedAt より新しくても、子が古ければ入らない', async () => {
    const root = await db.content.create({
      data: {
        title: 'root-touched',
        contentTypeId: 'cg',
        path: 'contents/cg/touched',
        diffGroupVersion: DIFF_GROUP_VERSION,
        diffGroupedAt: new Date(Date.now() - 5_000)
      }
    });
    await db.content.update({ where: { id: root.id }, data: { title: 'root-touched-2' } });

    expect(await loadDiffGroupScanCandidates(db)).toEqual([]);
  });

  it('版が古い家族は入る', async () => {
    const root = await db.content.create({
      data: {
        title: 'old-version',
        contentTypeId: 'cg',
        path: 'contents/cg/old',
        diffGroupVersion: DIFF_GROUP_VERSION - 1,
        diffGroupedAt: new Date(Date.now() + 60_000)
      }
    });

    const candidates = await loadDiffGroupScanCandidates(db);
    expect(candidates.map((c) => c.rootId)).toEqual([root.id]);
  });

  it('人が手直し済みの家族は edited: true で候補に入る', async () => {
    const root = await db.content.create({
      data: {
        title: 'edited-root',
        contentTypeId: 'cg',
        path: 'contents/cg/edited',
        diffGroupsEditedAt: new Date()
      }
    });

    const candidates = await loadDiffGroupScanCandidates(db);
    expect(candidates).toEqual([
      { rootId: root.id, title: 'edited-root', edited: true, memberCount: 1 }
    ]);
  });

  it('子は 1 家族として 1 件に数える', async () => {
    const root = await db.content.create({ data: { title: 'family', contentTypeId: 'cg' } });
    await db.content.create({
      data: { title: 'c1', contentTypeId: 'cg', path: 'contents/cg/c1', parentContentId: root.id }
    });
    await db.content.create({
      data: { title: 'c2', contentTypeId: 'cg', path: 'contents/cg/c2', parentContentId: root.id }
    });

    const candidates = await loadDiffGroupScanCandidates(db);
    expect(candidates).toEqual([
      { rootId: root.id, title: 'family', edited: false, memberCount: 3 }
    ]);
  });
});

describe('selectDiffGroupScanTargets', () => {
  it('includeEdited: false なら手直し済みを外す', async () => {
    const pending = await db.content.create({
      data: { title: 'pending', contentTypeId: 'cg', path: 'contents/cg/pending' }
    });
    const edited = await db.content.create({
      data: {
        title: 'edited',
        contentTypeId: 'cg',
        path: 'contents/cg/edited',
        diffGroupsEditedAt: new Date()
      }
    });

    const candidates = await loadDiffGroupScanCandidates(db);
    const withoutEdited = selectDiffGroupScanTargets(candidates, { includeEdited: false });
    expect(withoutEdited.map((c) => c.rootId)).toEqual([pending.id]);

    const withEdited = selectDiffGroupScanTargets(candidates, { includeEdited: true });
    expect(withEdited.map((c) => c.rootId).sort((a, b) => a - b)).toEqual(
      [pending.id, edited.id].sort((a, b) => a - b)
    );
  });

  it('limit で先頭から切れる（id 昇順）', async () => {
    const a = await db.content.create({
      data: { title: 'a', contentTypeId: 'cg', path: 'contents/cg/a' }
    });
    const b = await db.content.create({
      data: { title: 'b', contentTypeId: 'cg', path: 'contents/cg/b' }
    });
    await db.content.create({ data: { title: 'c', contentTypeId: 'cg', path: 'contents/cg/c' } });

    const candidates = await loadDiffGroupScanCandidates(db);
    const limited = selectDiffGroupScanTargets(candidates, { includeEdited: true, limit: 2 });
    expect(limited.map((c) => c.rootId)).toEqual([a.id, b.id]);
  });

  it('候補が空なら空', () => {
    expect(selectDiffGroupScanTargets([], { includeEdited: true })).toEqual([]);
  });
});

describe('countDiffGroupScan', () => {
  const candidate = (rootId: number, edited: boolean): DiffGroupScanCandidate => ({
    rootId,
    title: `title${rootId}`,
    edited,
    memberCount: 1
  });

  it('pending / edited / total を数える', () => {
    const counts = countDiffGroupScan([
      candidate(1, false),
      candidate(2, false),
      candidate(3, true)
    ]);
    expect(counts).toEqual({ pending: 2, edited: 1, total: 3 });
  });

  it('空なら全部 0', () => {
    expect(countDiffGroupScan([])).toEqual({ pending: 0, edited: 0, total: 0 });
  });
});
