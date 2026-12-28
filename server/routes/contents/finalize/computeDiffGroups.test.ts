// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import path from 'path';
import { createDb } from '../../../helpers/prismaClient';
import { persistDiffGroups } from '../../../helpers/diffGroups/persistDiffGroups';
import { DIFF_GROUP_VERSION } from '../../../helpers/diffGroups/diffGroupConstants';
import { computeDiffGroupsAfterFinalize } from './computeDiffGroups';
import type { StepCode } from '../../../helpers/finalizeStream';

// content を無条件 deleteMany するため専用 numbered DB（test169）
const testDbPath = path.resolve(__dirname, '../../../../prisma/test169.db');
const db = createDb(`file:${testDbPath}`);

let steps: StepCode[];
const writeProgress = (s: StepCode): void => {
  steps.push(s);
};

async function makeContent(contentTypeId: string, over: { parentContentId?: number } = {}) {
  return db.content.create({
    data: { title: contentTypeId, contentTypeId, path: 'contents/other/1', ...over }
  });
}

beforeEach(async () => {
  steps = [];
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  for (const id of ['cg', 'video']) {
    await db.contentType.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
});
afterAll(async () => {
  await db.$disconnect();
});

describe('computeDiffGroupsAfterFinalize', () => {
  it('画像系の作品は家族の版が立ち、進捗に diff_grouping が出る', async () => {
    const root = await makeContent('cg');
    await computeDiffGroupsAfterFinalize(db, '/nonexistent', root.id, writeProgress);
    const after = await db.content.findUniqueOrThrow({ where: { id: root.id } });
    expect(after.diffGroupVersion).toBe(DIFF_GROUP_VERSION);
    expect(steps).toEqual(['diff_grouping']);
  });

  // 動画・音声の作品に「0 組」の版を立てても意味が無い。母集団の条件と揃える
  it('画像系のメンバーを持たない家族は触らない', async () => {
    const root = await makeContent('video');
    await computeDiffGroupsAfterFinalize(db, '/nonexistent', root.id, writeProgress);
    const after = await db.content.findUniqueOrThrow({ where: { id: root.id } });
    expect(after.diffGroupVersion).toBeNull();
    expect(steps).toEqual([]);
  });

  it('本体が動画でも子が画像系なら家族を計算する', async () => {
    const root = await makeContent('video');
    await makeContent('cg', { parentContentId: root.id });
    await computeDiffGroupsAfterFinalize(db, '/nonexistent', root.id, writeProgress);
    const after = await db.content.findUniqueOrThrow({ where: { id: root.id } });
    expect(after.diffGroupVersion).toBe(DIFF_GROUP_VERSION);
  });

  // keep リビルドでファイルが差し替わると、人が直した行の指す絵が変わる
  it('計算し直すと手動修正の印は消える', async () => {
    const root = await makeContent('cg');
    await persistDiffGroups(db, root.id, [], 'edited');
    await computeDiffGroupsAfterFinalize(db, '/nonexistent', root.id, writeProgress);
    const after = await db.content.findUniqueOrThrow({ where: { id: root.id } });
    expect(after.diffGroupsEditedAt).toBeNull();
  });

  it('計算が失敗しても throw しない（finalize は成功する）', async () => {
    const root = await makeContent('cg');
    const compute = vi.fn().mockRejectedValue(new Error('boom'));
    await expect(
      computeDiffGroupsAfterFinalize(db, '/nonexistent', root.id, writeProgress, { compute })
    ).resolves.toBeUndefined();
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('存在しない作品では何もしない', async () => {
    await computeDiffGroupsAfterFinalize(db, '/nonexistent', 999999, writeProgress);
    expect(steps).toEqual([]);
  });
});
