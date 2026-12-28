import { describe, it, expect } from 'vitest';
import { buildContentsQueryParams } from './http';
import { defaultFilterState } from '../../types/ui';

// 購入日は日付（pdfrom / pdto）に加えて、端末のタイムゾーンでの日の境目を添える。
// サーバーは時刻つきの購入をこの境目で比べる（server/helpers/purchaseDateFilter.ts）
describe('buildContentsQueryParams の購入日', () => {
  it('pdfrom / pdto と一緒に pdfromAt（開始日の 0 時）/ pdtoAt（翌日の 0 時）を送る', () => {
    const q = buildContentsQueryParams({
      filters: {
        ...defaultFilterState,
        purchaseDateFrom: '2024-06-01',
        purchaseDateTo: '2024-06-30'
      }
    });
    expect(q.get('pdfrom')).toBe('2024-06-01');
    expect(q.get('pdto')).toBe('2024-06-30');
    expect(q.get('pdfromAt')).toBe(new Date(2024, 5, 1).toISOString());
    expect(q.get('pdtoAt')).toBe(new Date(2024, 6, 1).toISOString());
  });

  it('購入日が無ければ境目も送らない', () => {
    const q = buildContentsQueryParams({ filters: { ...defaultFilterState } });
    expect(q.has('pdfromAt')).toBe(false);
    expect(q.has('pdtoAt')).toBe(false);
  });
});
