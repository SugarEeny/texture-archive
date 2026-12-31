import { describe, expect, it } from 'vitest';
import type { PlanCreatorItem } from '../../../server/helpers/inbox/plans/planDtoTypes';
import {
  defaultPlanCreatorId,
  describePlanConfirmResult,
  planCreatorKeyOf
} from './planCreatorFilter';

const item = (over: Partial<PlanCreatorItem> = {}): PlanCreatorItem => ({
  platformId: 1,
  platform: 'pixivFANBOX',
  creatorExternalId: 'c-1',
  creatorName: 'おにはり',
  lastReceivedAt: '2026-10-09T12:00:00.000Z',
  planCount: 7,
  unregisteredCount: 3,
  goneUnboundCount: 0,
  creator: null,
  match: null,
  creatorCandidates: [],
  plans: [],
  ...over
});

describe('planCreatorKeyOf', () => {
  it('キーは <platformId>:<externalId>', () => {
    expect(planCreatorKeyOf(item({ platformId: 2, creatorExternalId: 'x' }))).toBe('2:x');
  });
});

describe('defaultPlanCreatorId', () => {
  const cand = (id: number) => ({
    id,
    name: `c${id}`,
    distinguishingText: null,
    via: 'name' as const
  });
  it('覚えた対応 / 名前一致（creator）が先', () => {
    expect(
      defaultPlanCreatorId(item({ creator: { id: 5, name: 'x' }, creatorCandidates: [cand(9)] }))
    ).toBe(5);
  });
  it('サーバーが決めていなければ、候補が 1 件でも人に選ばせる', () => {
    expect(defaultPlanCreatorId(item({ creatorCandidates: [cand(9)] }))).toBeNull();
    expect(defaultPlanCreatorId(item())).toBeNull();
    expect(defaultPlanCreatorId(item({ creatorCandidates: [cand(1), cand(2)] }))).toBeNull();
  });
});

describe('describePlanConfirmResult', () => {
  const res = (over: Partial<Parameters<typeof describePlanConfirmResult>[0]['plans']> = {}) => ({
    outcome: 'unchanged' as const,
    plans: { created: 2, updated: 0, bound: 1, renameSkipped: [], conflicts: [], ...over },
    banners: { written: 0, failed: 0 }
  });
  it('登録と結びつけの件数', () => {
    expect(describePlanConfirmResult(res())).toBe(
      '3 件をマスタに反映しました（新規 2 ・ 結びつけ 1）'
    );
  });
  it('衝突は件数と名前を添える', () => {
    const r = res({ conflicts: [{ rowId: 1, externalId: 'e', name: 'ライト' }] });
    expect(describePlanConfirmResult(r)).toContain('1 件は結べませんでした（ライト）');
  });
});
