// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { diffCollectedPlans, type ExistingCollectedPlan } from './diffCollectedPlans';
import type { PlanInput } from './plansSchema';

const NOW = new Date('2026-10-06T00:00:00Z');
const EARLIER = new Date('2026-09-01T00:00:00Z');

function incoming(externalId: string, over: Partial<PlanInput> = {}): PlanInput {
  return { externalId, name: `名前-${externalId}`, fee: 500, currency: 'JPY', ...over };
}

function existing(
  id: number,
  planExternalId: string,
  over: Partial<ExistingCollectedPlan> = {}
): ExistingCollectedPlan {
  return {
    id,
    planExternalId,
    creatorName: '作者',
    name: `名前-${planExternalId}`,
    fee: 500,
    currency: 'JPY',
    description: null,
    adult: null,
    supporting: false,
    position: 0,
    goneAt: null,
    ...over
  };
}

const run = (rows: ExistingCollectedPlan[], plans: PlanInput[], creatorName = '作者') =>
  diffCollectedPlans(rows, plans, creatorName, NOW);

describe('diffCollectedPlans', () => {
  it('既存に無い externalId は作る（position は配列の 0 起点）', () => {
    const r = run([], [incoming('a'), incoming('b', { description: '説明', adult: true })]);
    expect(r.counts).toMatchObject({ created: 2, updated: 0, unchanged: 0, gone: 0 });
    expect(r.creates[1]).toMatchObject({
      planExternalId: 'b',
      position: 1,
      description: '説明',
      adult: true,
      supporting: false,
      goneAt: null,
      lastSeenAt: NOW,
      creatorName: '作者'
    });
    expect(r.creates[0]).toMatchObject({ description: null, adult: null });
  });

  it('列が全く同じなら unchanged（書き込みは lastSeenAt の更新だけ）', () => {
    const r = run([existing(1, 'a')], [incoming('a')]);
    expect(r.counts).toMatchObject({ created: 0, updated: 0, unchanged: 1, gone: 0 });
    expect(r.updates).toEqual([]);
    expect(r.touchIds).toEqual([1]);
  });

  it('小数の月額（3.5 USD）が同じなら変更ありにしない', () => {
    const r = run(
      [existing(1, 'a', { fee: 3.5, currency: 'USD' })],
      [incoming('a', { fee: 3.5, currency: 'USD' })]
    );
    expect(r.counts).toMatchObject({ updated: 0, unchanged: 1 });
  });

  it('値が変われば更新し、変わった列だけでなく全列を後勝ちで書く', () => {
    const r = run([existing(1, 'a')], [incoming('a', { fee: 800 })]);
    expect(r.counts.updated).toBe(1);
    expect(r.updates[0]).toMatchObject({
      id: 1,
      data: { fee: 800, name: '名前-a', goneAt: null, lastSeenAt: NOW }
    });
    expect(r.touchIds).toEqual([]);
  });

  it('position や作者の表記の違いも更新として数える', () => {
    expect(run([existing(1, 'a', { position: 3 })], [incoming('a')]).counts.updated).toBe(1);
    expect(run([existing(1, 'a')], [incoming('a')], '新しい表記').counts.updated).toBe(1);
  });

  it('一覧に無い既存行は goneAt が null のときだけ現在時刻を入れる', () => {
    const r = run(
      [existing(1, 'a'), existing(2, 'b', { goneAt: EARLIER })],
      [incoming('c', { fee: 1 })]
    );
    expect(r.counts.gone).toBe(1);
    expect(r.markGone).toEqual([{ id: 1, goneAt: NOW }]);
  });

  it('再び現れた行は goneAt を null に戻す（更新として数える）', () => {
    const r = run([existing(1, 'a', { goneAt: EARLIER })], [incoming('a')]);
    expect(r.counts).toMatchObject({ updated: 1, unchanged: 0, reappeared: 1 });
    expect(r.updates[0].data.goneAt).toBeNull();
  });

  it('updatedAt には依らない（比較に使うのは列の値だけ）', () => {
    const row = { ...existing(1, 'a'), updatedAt: new Date(0) } as ExistingCollectedPlan;
    expect(run([row], [incoming('a')]).counts.unchanged).toBe(1);
  });
});
