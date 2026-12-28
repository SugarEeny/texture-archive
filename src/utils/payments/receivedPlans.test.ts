import { describe, expect, it } from 'vitest';
import type { CollectedPlanDto } from '../../../server/helpers/inbox/payments/paymentDtoTypes';
import { receivedPlanStatus, summarizeReceivedPlans } from './receivedPlans';

function plan(over: Partial<CollectedPlanDto> = {}): CollectedPlanDto {
  return {
    id: 1,
    name: 'ライト',
    fee: 300,
    currency: 'JPY',
    description: null,
    adult: null,
    supporting: false,
    gone: false,
    planId: null,
    imageUrl: null,
    ...over
  };
}

describe('receivedPlanStatus', () => {
  it('消えていて planId が無ければ gone', () => {
    expect(receivedPlanStatus(plan({ gone: true }))).toBe('gone');
  });
  it('消えていれば planId があっても gone', () => {
    expect(receivedPlanStatus(plan({ gone: true, planId: 3 }))).toBe('gone');
  });
  it('planId があれば registered', () => {
    expect(receivedPlanStatus(plan({ planId: 3 }))).toBe('registered');
  });
  it('それ以外は unregistered', () => {
    expect(receivedPlanStatus(plan())).toBe('unregistered');
  });
});

describe('summarizeReceivedPlans', () => {
  it('件数と、0 件の項目を省いた内訳を返す', () => {
    const s = summarizeReceivedPlans([
      plan({ id: 1 }),
      plan({ id: 2, supporting: true }),
      plan({ id: 3 }),
      plan({ id: 4, gone: true })
    ]);
    expect(s.count).toBe(4);
    expect(s.unregistered).toBe(3);
    expect(s.text).toBe('未登録 3 ・ いま支援中 1');
  });
  it('未登録も支援中も 0 なら内訳は空（件数だけ）', () => {
    const s = summarizeReceivedPlans([plan({ planId: 2 }), plan({ id: 2, gone: true })]);
    expect(s.text).toBe('');
    expect(s.count).toBe(2);
    expect(s.unregistered).toBe(0);
  });
  it('空なら空文字', () => {
    expect(summarizeReceivedPlans([])).toEqual({ count: 0, unregistered: 0, text: '' });
  });
});
