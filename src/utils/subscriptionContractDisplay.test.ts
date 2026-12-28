import { describe, it, expect } from 'vitest';
import {
  CYCLE_LABELS,
  encodeContractTarget,
  decodeContractTarget,
  contractTargetOf,
  formatContractPeriod,
  contractStatus
} from './subscriptionContractDisplay';

describe('CYCLE_LABELS', () => {
  it('周期を日本語で引ける', () => {
    expect(CYCLE_LABELS.monthly).toBe('月額');
    expect(CYCLE_LABELS.yearly).toBe('年額');
    expect(CYCLE_LABELS.once).toBe('単発');
  });
});

describe('encodeContractTarget / decodeContractTarget', () => {
  it('プランとプラットフォームを1つの select 値に畳んで往復できる', () => {
    expect(encodeContractTarget({ kind: 'plan', id: 3 })).toBe('plan:3');
    expect(encodeContractTarget({ kind: 'platform', id: 7 })).toBe('platform:7');
    expect(decodeContractTarget('plan:3')).toEqual({ kind: 'plan', id: 3 });
    expect(decodeContractTarget('platform:7')).toEqual({ kind: 'platform', id: 7 });
  });

  it('壊れた値は null にする（planId と platformId の両方が空のまま送られないように）', () => {
    expect(decodeContractTarget('')).toBeNull();
    expect(decodeContractTarget('plan:')).toBeNull();
    expect(decodeContractTarget('plan:abc')).toBeNull();
    expect(decodeContractTarget('plan')).toBeNull();
    expect(decodeContractTarget('bogus:1')).toBeNull();
    expect(decodeContractTarget('plan:0')).toBeNull();
  });
});

describe('contractTargetOf', () => {
  it('契約の planId / platformId から対象を復元する', () => {
    expect(contractTargetOf({ planId: 3, platformId: null })).toEqual({ kind: 'plan', id: 3 });
    expect(contractTargetOf({ planId: null, platformId: 7 })).toEqual({
      kind: 'platform',
      id: 7
    });
  });

  it('どちらも無ければ null（サーバが排他を保証するので両方入ることは無い）', () => {
    expect(contractTargetOf({ planId: null, platformId: null })).toBeNull();
  });
});

describe('formatContractPeriod', () => {
  it('解約日が無ければ継続中と出す', () => {
    expect(formatContractPeriod({ startedAt: '2026-03-01', endedAt: null, cycle: 'monthly' })).toBe(
      '2026-03-01 〜 継続中'
    );
  });

  it('解約日があれば期間を出す', () => {
    expect(
      formatContractPeriod({ startedAt: '2025-01-01', endedAt: '2025-12-31', cycle: 'yearly' })
    ).toBe('2025-01-01 〜 2025-12-31');
  });

  // 単発は endedAt が常に null なので、他と同じ書式に流すと契約が続いているように読める
  it('単発は支払日だけを出す（継続中と書かない）', () => {
    expect(formatContractPeriod({ startedAt: '2026-05-10', endedAt: null, cycle: 'once' })).toBe(
      '2026-05-10'
    );
  });
});

describe('contractStatus', () => {
  it('解約日が無ければ active', () => {
    expect(contractStatus({ endedAt: null, cycle: 'monthly' })).toBe('active');
    expect(contractStatus({ endedAt: null, cycle: 'yearly' })).toBe('active');
  });

  it('解約日があれば ended', () => {
    expect(contractStatus({ endedAt: '2026-06-30', cycle: 'monthly' })).toBe('ended');
  });

  // 単発は期間を持たないので、continuing/ended のどちらを返しても嘘になる
  it('単発（once）は endedAt の値に関わらず null', () => {
    expect(contractStatus({ endedAt: null, cycle: 'once' })).toBeNull();
    expect(contractStatus({ endedAt: '2026-06-30', cycle: 'once' })).toBeNull();
  });
});
