import { describe, it, expect } from 'vitest';
import { buildPurchaseDateFilter } from './purchaseDateFilter';

// 時刻不明の購入日は「暦の日付を UTC 0 時に置いた値」、時刻ありは本当の瞬間。
// 同じ値でも意味が違うので、acquiredTimeKnown で分けて比べる（server/helpers/priceRecordAcquiredAt.ts）
describe('buildPurchaseDateFilter', () => {
  it('from / to が両方無ければ undefined', () => {
    expect(buildPurchaseDateFilter({ from: null, to: null })).toBeUndefined();
  });

  it('時刻不明は暦の日付で両端を含み、時刻ありは端末の日の境目（to は翌日 0 時より前）で比べる', () => {
    // 日本時間の 2024-06-01 〜 2024-06-30
    const where = buildPurchaseDateFilter({
      from: '2024-06-01',
      to: '2024-06-30',
      fromAt: '2024-05-31T15:00:00.000Z',
      toAt: '2024-06-30T15:00:00.000Z'
    });
    expect(where).toEqual({
      priceRecords: {
        some: {
          OR: [
            {
              acquiredTimeKnown: false,
              acquiredAt: { gte: new Date('2024-06-01'), lte: new Date('2024-06-30') }
            },
            {
              acquiredTimeKnown: true,
              acquiredAt: {
                gte: new Date('2024-05-31T15:00:00.000Z'),
                lt: new Date('2024-06-30T15:00:00.000Z')
              }
            }
          ]
        }
      }
    });
  });

  // API を直接呼ぶ側は境目を添えないことがある。終了日の分が漏れないよう翌日の UTC 0 時より前にする
  it('境目が添えられていなければ時刻ありは UTC の日の境目で比べる', () => {
    const where = buildPurchaseDateFilter({ from: '2024-06-01', to: '2024-06-30' });
    expect(JSON.stringify(where)).toContain(
      JSON.stringify({
        acquiredTimeKnown: true,
        acquiredAt: { gte: new Date('2024-06-01'), lt: new Date('2024-07-01') }
      })
    );
  });

  it('壊れた境目は無視して UTC の日の境目へ倒す', () => {
    const where = buildPurchaseDateFilter({
      from: null,
      to: '2024-12-31',
      toAt: 'not-a-date'
    });
    expect(JSON.stringify(where)).toContain(
      JSON.stringify({ acquiredTimeKnown: true, acquiredAt: { lt: new Date('2025-01-01') } })
    );
  });

  it('片側だけなら片側だけで比べる', () => {
    const where = buildPurchaseDateFilter({
      from: '2024-06-01',
      to: null,
      fromAt: '2024-05-31T15:00:00.000Z'
    });
    expect(where).toEqual({
      priceRecords: {
        some: {
          OR: [
            { acquiredTimeKnown: false, acquiredAt: { gte: new Date('2024-06-01') } },
            {
              acquiredTimeKnown: true,
              acquiredAt: { gte: new Date('2024-05-31T15:00:00.000Z') }
            }
          ]
        }
      }
    });
  });
});
