// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { Prisma } from '../prismaClient';
import { HttpError } from '../HttpError';
import type { ContractInput } from '../../routes/subscriptionContractsDto';
import { assertContractIsPlaceable } from './placeContract';

// DB を使わず、判定が呼ぶ 3 つの findUnique / findMany だけを差し替えた tx で確かめる
// （実 DB を通した振る舞いは server/routes/subscriptionContracts.test.ts が網羅する）
interface FakeData {
  planIds?: number[];
  platformIds?: number[];
  siblings?: {
    id: number;
    planId: number | null;
    platformId: number | null;
    cycle: 'monthly' | 'yearly' | 'once';
    startedAt: Date;
    endedAt: Date | null;
  }[];
}

function fakeTx(data: FakeData = {}) {
  const calls: string[] = [];
  const tx = {
    subscriptionPlan: {
      findUnique: async ({ where }: { where: { id: number } }) => {
        calls.push('plan');
        return data.planIds?.includes(where.id) ? { id: where.id } : null;
      }
    },
    platform: {
      findUnique: async ({ where }: { where: { id: number } }) => {
        calls.push('platform');
        return data.platformIds?.includes(where.id) ? { id: where.id } : null;
      }
    },
    subscriptionContract: {
      findMany: async () => {
        calls.push('siblings');
        return data.siblings ?? [];
      }
    }
  } as unknown as Prisma.TransactionClient;
  return { tx, calls };
}

const input = (over: Partial<ContractInput> = {}): ContractInput => ({
  planId: 1,
  platformId: null,
  amount: 500,
  currency: 'JPY',
  baseAmount: null,
  cycle: 'monthly',
  startedAt: '2026-01-10',
  endedAt: null,
  note: null,
  source: 'manual',
  externalRef: null,
  ...over
});

const day = (s: string) => new Date(`${s}T00:00:00.000Z`);

async function failure(p: Promise<void>): Promise<HttpError> {
  try {
    await p;
  } catch (e) {
    return e as HttpError;
  }
  throw new Error('投げられるはずが成功した');
}

describe('assertContractIsPlaceable', () => {
  it('プランが無ければ 400（重複の検査へ進まない）', async () => {
    const { tx, calls } = fakeTx();
    const e = await failure(assertContractIsPlaceable(tx, input()));
    expect(e).toBeInstanceOf(HttpError);
    expect([e.status, e.message]).toEqual([400, '指定されたプランが見つかりません']);
    expect(calls).toEqual(['plan']);
  });

  it('プラットフォーム対象で、無ければ 400', async () => {
    const { tx } = fakeTx();
    const e = await failure(assertContractIsPlaceable(tx, input({ planId: null, platformId: 3 })));
    expect([e.status, e.message]).toEqual([400, '指定されたプラットフォームが見つかりません']);
  });

  it('対象があり、重複が無ければ通る', async () => {
    const { tx, calls } = fakeTx({ planIds: [1] });
    await expect(assertContractIsPlaceable(tx, input())).resolves.toBeUndefined();
    expect(calls).toEqual(['plan', 'siblings']);
  });

  it('期間が重複する契約があれば 409 で、extra.conflictId に相手の id を載せる', async () => {
    const { tx } = fakeTx({
      planIds: [1],
      siblings: [
        {
          id: 7,
          planId: 1,
          platformId: null,
          cycle: 'monthly',
          startedAt: day('2026-01-01'),
          endedAt: null
        }
      ]
    });
    const e = await failure(assertContractIsPlaceable(tx, input()));
    expect(e.status).toBe(409);
    expect(e.message).toContain('2026-01-01 〜 継続中');
    expect(e.extra).toEqual({ conflictId: 7 });
  });

  it('翌日から始まる（前の終了日の翌日 = 次の開始日）は重複ではない', async () => {
    const { tx } = fakeTx({
      planIds: [1],
      siblings: [
        {
          id: 7,
          planId: 1,
          platformId: null,
          cycle: 'monthly',
          startedAt: day('2025-12-10'),
          endedAt: day('2026-01-09')
        }
      ]
    });
    await expect(assertContractIsPlaceable(tx, input())).resolves.toBeUndefined();
  });

  it('更新（selfId）では自分自身を重複とみなさない', async () => {
    const { tx } = fakeTx({
      planIds: [1],
      siblings: [
        {
          id: 7,
          planId: 1,
          platformId: null,
          cycle: 'monthly',
          startedAt: day('2026-01-01'),
          endedAt: null
        }
      ]
    });
    await expect(assertContractIsPlaceable(tx, input(), 7)).resolves.toBeUndefined();
  });
});
