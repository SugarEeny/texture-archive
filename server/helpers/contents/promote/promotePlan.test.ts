import { describe, expect, it } from 'vitest';
import { buildPromotePlan, type PromoteSide } from './promotePlan';

const D1 = new Date('2020-01-01T00:00:00Z');
const D2 = new Date('2021-02-02T00:00:00Z');
const D3 = new Date('2022-03-03T00:00:00Z');
const D4 = new Date('2023-04-04T00:00:00Z');

function side(over: Partial<PromoteSide> & { id: number }): PromoteSide {
  return {
    title: `T${over.id}`,
    label: null,
    platformId: null,
    externalId: null,
    url: null,
    releaseDate: null,
    releasedAt: null,
    maturityRatingId: null,
    score: 0,
    volNumber: null,
    seriesId: null,
    createdAt: D1,
    accessedAt: null,
    diffGroupVersion: null,
    diffGroupedAt: null,
    diffGroupsEditedAt: null,
    ...over
  };
}

const oldMain = side({
  id: 1,
  title: '本体',
  platformId: 5,
  externalId: 'A',
  url: 'https://a',
  releaseDate: D1,
  releasedAt: D2,
  maturityRatingId: 'r18',
  score: 4,
  volNumber: 1,
  seriesId: 9,
  createdAt: D1,
  accessedAt: D2,
  diffGroupVersion: 3,
  diffGroupedAt: D3,
  diffGroupsEditedAt: D4
});
const newMain = side({
  id: 2,
  title: '差分',
  label: '表紙差分',
  platformId: 6,
  externalId: 'B',
  url: 'https://b',
  releaseDate: D3,
  releasedAt: null,
  maturityRatingId: null,
  score: 2,
  volNumber: 2,
  seriesId: null,
  createdAt: D4,
  accessedAt: null
});

describe('buildPromotePlan', () => {
  it('単値を交換する（旧本体へ新本体の値、新本体へ旧本体の値）', () => {
    const plan = buildPromotePlan(oldMain, newMain, [3]);
    expect(plan.oldMainData).toMatchObject({
      title: '差分',
      platformId: 6,
      externalId: 'B',
      url: 'https://b',
      releaseDate: D3,
      releasedAt: null,
      maturityRatingId: null,
      score: 2,
      volNumber: 2,
      seriesId: null,
      createdAt: D4,
      accessedAt: null,
      diffGroupVersion: null,
      diffGroupedAt: null,
      diffGroupsEditedAt: null
    });
    expect(plan.newMainData).toMatchObject({
      title: '本体',
      platformId: 5,
      externalId: 'A',
      url: 'https://a',
      releaseDate: D1,
      releasedAt: D2,
      maturityRatingId: 'r18',
      score: 4,
      volNumber: 1,
      seriesId: 9,
      createdAt: D1,
      accessedAt: D2,
      diffGroupVersion: 3,
      diffGroupedAt: D3,
      diffGroupsEditedAt: D4
    });
  });

  it('id・形式・パス・サムネ・指紋などは交換対象に含めない', () => {
    const plan = buildPromotePlan(oldMain, newMain, []);
    for (const data of [plan.oldMainData, plan.newMainData]) {
      for (const key of ['id', 'contentTypeId', 'path', 'thumbnailPath', 'fingerprintVersion']) {
        expect(data).not.toHaveProperty(key);
      }
    }
  });

  it('旧本体のラベルは空のときだけ旧題名で埋め、あれば残す。新本体のラベルは書かない', () => {
    const empty = buildPromotePlan(oldMain, newMain, []);
    expect(empty.oldMainData.label).toBe('本体');
    expect(empty.newMainData).not.toHaveProperty('label');

    const blank = buildPromotePlan(side({ ...oldMain, label: '  ' }), newMain, []);
    expect(blank.oldMainData.label).toBe('本体');

    const kept = buildPromotePlan(side({ ...oldMain, label: '初版' }), newMain, []);
    expect(kept.oldMainData.label).toBe('初版');
  });

  // 1 回目の入れ替えで旧本体のラベルに旧題名を入れるので、入れ替え直すとそのラベルが本体に残る。
  // 受け取る題名と同じラベルは本体では要らないので消し、2 回で元のラベル（空）へ戻す
  it('新本体のラベルが受け取る題名と同じなら空にする（入れ替え直しで元に戻す）', () => {
    // 1 回目の後: 今の本体は旧差分（題名は交換済みで「本体」）、元の本体は題名「差分」・ラベル「本体」
    const currentMain = side({ ...newMain, title: '本体' });
    const formerMain = side({ ...oldMain, title: '差分', label: '本体' });
    const back = buildPromotePlan(currentMain, formerMain, []);
    expect(back.newMainData.label).toBeNull();
    expect(back.newMainData.title).toBe('本体');

    const differs = buildPromotePlan(oldMain, side({ ...newMain, label: '表紙差分' }), []);
    expect(differs.newMainData).not.toHaveProperty('label');
  });

  it('parentContentId: 新本体は null、旧本体と兄弟は新本体', () => {
    const plan = buildPromotePlan(oldMain, newMain, [3, 4]);
    expect(plan.newMainData.parentContentId).toBeNull();
    expect(plan.oldMainData.parentContentId).toBe(2);
    expect(plan.siblingIds).toEqual([3, 4]);
    expect(plan.newParentId).toBe(2);
  });

  it('externalId: 両方 null なら 1 段で書く。どちらかがあれば先に外す 2 段', () => {
    const bothNull = buildPromotePlan(
      side({ id: 1, platformId: 5 }),
      side({ id: 2, platformId: 5 }),
      []
    );
    expect(bothNull.clearExternalIdFirst).toBe(false);
    expect(buildPromotePlan(oldMain, newMain, []).clearExternalIdFirst).toBe(true);
    expect(buildPromotePlan(oldMain, side({ id: 2, platformId: 6 }), []).clearExternalIdFirst).toBe(
      true
    );
  });

  it('入れ替え後の状態で逆向きに promote すると単値が元へ戻る', () => {
    const once = buildPromotePlan(oldMain, newMain, []);
    // id1 は新本体の値、id2 は旧本体の値を持つ状態。今度は id1 を本体へ戻す
    const state1 = side({ ...once.oldMainData, id: 1 });
    const state2 = side({ ...once.newMainData, id: 2 });
    const twice = buildPromotePlan(state2, state1, []);
    expect(twice.newMainData).toMatchObject({
      title: oldMain.title,
      externalId: oldMain.externalId,
      createdAt: oldMain.createdAt,
      diffGroupVersion: oldMain.diffGroupVersion
    });
    expect(twice.oldMainData).toMatchObject({
      title: newMain.title,
      externalId: newMain.externalId,
      createdAt: newMain.createdAt
    });
  });
});
