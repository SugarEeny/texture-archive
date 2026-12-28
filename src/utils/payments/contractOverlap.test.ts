import { describe, it, expect } from 'vitest';
import { findOverlappingContract } from './contractOverlap';
import type { PaymentContractDto } from '../../../server/helpers/inbox/payments/paymentDtoTypes';

function contract(over: Partial<PaymentContractDto> = {}): PaymentContractDto {
  return {
    id: 1,
    cycle: 'monthly',
    startedAt: '2025-01-15',
    endedAt: null,
    amount: 500,
    currency: 'JPY',
    planId: 10,
    dismissedEndDay: null,
    label: '山田太郎 / スタンダード',
    ...over
  };
}

describe('findOverlappingContract', () => {
  const target = contract({ id: 1, planId: 10 });

  it('別プランの契約と期間が重なれば、その契約を返す（継続中どうしも重なる）', () => {
    const other = contract({ id: 2, planId: 11, startedAt: '2025-03-01', label: '別プラン' });
    expect(findOverlappingContract(target, [target, other])).toBe(other);
  });

  it('同じ日に終わって始まる期間は、その日が両方に含まれるので重なる', () => {
    const ended = contract({ id: 1, planId: 10, endedAt: '2025-03-01' });
    const next = contract({ id: 2, planId: 11, startedAt: '2025-03-01' });
    expect(findOverlappingContract(ended, [ended, next])).toBe(next);
  });

  it('終わりの翌日から始まる期間は重ならない', () => {
    const ended = contract({ id: 1, planId: 10, endedAt: '2025-03-01' });
    const next = contract({ id: 2, planId: 11, startedAt: '2025-03-02' });
    expect(findOverlappingContract(ended, [ended, next])).toBeNull();
  });

  it('終わった期間が、離れた後の契約とは重ならない', () => {
    const ended = contract({ id: 1, planId: 10, endedAt: '2025-03-01' });
    const later = contract({ id: 2, planId: 11, startedAt: '2025-06-01' });
    expect(findOverlappingContract(ended, [ended, later])).toBeNull();
  });

  it('自分自身・同じプランの契約・単発（once）は対象外', () => {
    const same = contract({ id: 2, planId: 10, startedAt: '2025-02-01' });
    const once = contract({ id: 3, planId: 11, cycle: 'once', startedAt: '2025-02-01' });
    expect(findOverlappingContract(target, [target, same, once])).toBeNull();
  });

  it('プラットフォーム契約（planId なし）は別の契約として重なりを見る', () => {
    const platform = contract({ id: 2, planId: null, startedAt: '2025-02-01' });
    expect(findOverlappingContract(target, [platform])).toBe(platform);
  });

  it('複数あれば開始日の早いものを返す', () => {
    const a = contract({ id: 2, planId: 11, startedAt: '2025-05-01' });
    const b = contract({ id: 3, planId: 12, startedAt: '2025-02-01' });
    expect(findOverlappingContract(target, [a, b])).toBe(b);
  });
});
