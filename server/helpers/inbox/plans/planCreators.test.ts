import { describe, it, expect } from 'vitest';
import { groupPlanCreators, type PlanCreatorRow } from './planCreators';

let seq = 0;
const row = (over: Partial<PlanCreatorRow> = {}): PlanCreatorRow => {
  seq += 1;
  return {
    id: seq,
    platformId: 1,
    platform: { name: 'サイト' },
    creatorExternalId: 'c1',
    creatorName: '作家',
    name: `プラン${seq}`,
    fee: 500,
    currency: 'JPY',
    description: null,
    adult: null,
    supporting: false,
    position: 0,
    goneAt: null,
    planId: null,
    lastSeenAt: new Date('2026-10-01T00:00:00Z'),
    imagePath: null,
    imageHash: null,
    ...over
  };
};

describe('groupPlanCreators', () => {
  it('支払先（プラットフォーム × ID）ごとに畳み、数を数える', () => {
    const [g, ...rest] = groupPlanCreators([
      row({ position: 0 }),
      row({ position: 1, planId: 9 }),
      row({ position: 2, goneAt: new Date() }),
      row({ position: 3, goneAt: new Date(), planId: 8 }),
      row({ platformId: 2, platform: { name: '別' } })
    ]).filter((x) => x.platformId === 1);
    expect(rest).toEqual([]);
    expect(g).toMatchObject({ planCount: 2, unregisteredCount: 1, goneUnboundCount: 1 });
    expect(g.plans).toHaveLength(4);
  });

  it('plans は消えていない行（position 順）→ 消えた行の順', () => {
    const [g] = groupPlanCreators([
      row({ name: 'gone', position: 0, goneAt: new Date() }),
      row({ name: 'b', position: 2 }),
      row({ name: 'a', position: 1 })
    ]);
    expect(g.plans.map((p) => p.name)).toEqual(['a', 'b', 'gone']);
  });

  it('名前と最終受信は最も新しく見えた行から取る', () => {
    const [g] = groupPlanCreators([
      row({ creatorName: '旧表記', lastSeenAt: new Date('2026-09-01T00:00:00Z') }),
      row({ creatorName: '新表記', lastSeenAt: new Date('2026-10-05T00:00:00Z') })
    ]);
    expect(g.creatorName).toBe('新表記');
    expect(g.lastReceivedAt).toBe('2026-10-05T00:00:00.000Z');
  });

  it('並び: 未登録あり → 最終受信が新しい順 → 名前', () => {
    const rows = [
      row({
        creatorExternalId: 'done-new',
        creatorName: 'Z',
        planId: 1,
        lastSeenAt: new Date('2026-10-09T00:00:00Z')
      }),
      row({
        creatorExternalId: 'open-old',
        creatorName: 'B',
        lastSeenAt: new Date('2026-10-01T00:00:00Z')
      }),
      row({
        creatorExternalId: 'open-new',
        creatorName: 'C',
        lastSeenAt: new Date('2026-10-03T00:00:00Z')
      }),
      row({
        creatorExternalId: 'done-old',
        creatorName: 'A',
        planId: 2,
        lastSeenAt: new Date('2026-10-02T00:00:00Z')
      })
    ];
    expect(groupPlanCreators(rows).map((g) => g.creatorExternalId)).toEqual([
      'open-new',
      'open-old',
      'done-new',
      'done-old'
    ]);
  });

  it('消えた未登録だけの支払先は未登録なし扱い（先頭に出さない）', () => {
    const rows = [
      row({
        creatorExternalId: 'gone-only',
        goneAt: new Date(),
        lastSeenAt: new Date('2026-10-09T00:00:00Z')
      }),
      row({ creatorExternalId: 'open', lastSeenAt: new Date('2026-10-01T00:00:00Z') })
    ];
    expect(groupPlanCreators(rows).map((g) => g.creatorExternalId)).toEqual(['open', 'gone-only']);
  });

  it('画像があれば plans に imageUrl が載る', () => {
    const [g] = groupPlanCreators([
      row({ imagePath: '.inbox/plans/x/a.png', imageHash: 'a'.repeat(64) })
    ]);
    expect(g.plans[0].imageUrl).toMatch(/^\/api\/inbox\/plans\/\d+\/image\?v=a{12}$/);
  });
});
