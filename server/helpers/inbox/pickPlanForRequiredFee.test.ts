import { describe, it, expect } from 'vitest';
import { pickPlanForRequiredFee, type PlanForPick } from './pickPlanForRequiredFee';

const PLATFORM = 1;

function plan(over: Partial<PlanForPick> & { id: number }): PlanForPick {
  return {
    name: `プラン${over.id}`,
    tier: 1,
    fee: 500,
    currency: 'JPY',
    archivedAt: null,
    collectedPlan: null,
    ...over
  };
}

const need = (amount: number, currency = 'JPY') => ({ amount, currency });

describe('pickPlanForRequiredFee', () => {
  it('必要額以上のうち一番安いプランを選ぶ', () => {
    const picked = pickPlanForRequiredFee(
      need(300),
      [plan({ id: 1, fee: 1000 }), plan({ id: 2, fee: 500 }), plan({ id: 3, fee: 200 })],
      PLATFORM
    );
    expect(picked?.id).toBe(2);
  });

  it('必要額ちょうどのプランも満たす', () => {
    expect(pickPlanForRequiredFee(need(500), [plan({ id: 1, fee: 500 })], PLATFORM)?.id).toBe(1);
  });

  it('満たすプランが無ければ null', () => {
    expect(pickPlanForRequiredFee(need(900), [plan({ id: 1, fee: 500 })], PLATFORM)).toBeNull();
  });

  it('必要額 0 は null（どのプランでも読める＝決められない）', () => {
    expect(pickPlanForRequiredFee(need(0), [plan({ id: 1 })], PLATFORM)).toBeNull();
  });

  it('プランが無ければ null', () => {
    expect(pickPlanForRequiredFee(need(300), [], PLATFORM)).toBeNull();
  });

  it('廃止済み・月額なし・通貨違いは母集団に入らない', () => {
    const picked = pickPlanForRequiredFee(
      need(300),
      [
        plan({ id: 1, fee: 400, archivedAt: new Date() }),
        plan({ id: 2, fee: null, currency: null }),
        plan({ id: 3, fee: 400, currency: 'USD' }),
        plan({ id: 4, fee: 900 })
      ],
      PLATFORM
    );
    expect(picked?.id).toBe(4);
  });

  it('同じ platform の CollectedPlan に結ばれたものがあれば、それだけに絞る', () => {
    const picked = pickPlanForRequiredFee(
      need(300),
      [
        plan({ id: 1, fee: 400 }),
        plan({ id: 2, fee: 800, collectedPlan: { platformId: PLATFORM, supporting: false } })
      ],
      PLATFORM
    );
    expect(picked?.id).toBe(2);
  });

  it('別 platform の CollectedPlan は絞り込みに使わない', () => {
    const picked = pickPlanForRequiredFee(
      need(300),
      [
        plan({ id: 1, fee: 400 }),
        plan({ id: 2, fee: 800, collectedPlan: { platformId: 99, supporting: false } })
      ],
      PLATFORM
    );
    expect(picked?.id).toBe(1);
  });

  it('絞り込んだ結果が必要額を満たさなければ null（絞り込み外へは広げない）', () => {
    const picked = pickPlanForRequiredFee(
      need(600),
      [
        plan({ id: 1, fee: 700 }),
        plan({ id: 2, fee: 500, collectedPlan: { platformId: PLATFORM, supporting: false } })
      ],
      PLATFORM
    );
    expect(picked).toBeNull();
  });

  it('同額は supporting → tier の小さい順 → id の順', () => {
    const link = (supporting: boolean) => ({ platformId: PLATFORM, supporting });
    expect(
      pickPlanForRequiredFee(
        need(300),
        [plan({ id: 1, collectedPlan: link(false) }), plan({ id: 2, collectedPlan: link(true) })],
        PLATFORM
      )?.id
    ).toBe(2);
    expect(
      pickPlanForRequiredFee(
        need(300),
        [plan({ id: 1, tier: 3 }), plan({ id: 2, tier: 2 })],
        PLATFORM
      )?.id
    ).toBe(2);
    expect(
      pickPlanForRequiredFee(need(300), [plan({ id: 5 }), plan({ id: 4 })], PLATFORM)?.id
    ).toBe(4);
  });

  it('返すのは id / name / fee / currency', () => {
    expect(pickPlanForRequiredFee(need(300), [plan({ id: 1, name: 'A' })], PLATFORM)).toEqual({
      id: 1,
      name: 'A',
      fee: 500,
      currency: 'JPY'
    });
  });
});
