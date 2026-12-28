import { describe, expect, it } from 'vitest';
import type { PaymentProposal } from '../../../server/helpers/inbox/payments/planPaymentProposals';
import type { PaymentDto } from '../../../server/helpers/inbox/payments/paymentDtoTypes';
import {
  canConfirmProposal,
  lastPaidDay,
  pendingPaymentIds,
  proposalHeading,
  proposalKey,
  proposalSubtitle,
  proposalTag
} from './proposalView';

const pay = (id: number, paidDay: string, over: Partial<PaymentDto> = {}): PaymentDto => ({
  id,
  platformId: 1,
  platform: 'サンプル支援サイト',
  paymentId: `pay-${id}`,
  paidAt: `${paidDay}T00:00:00.000Z`,
  paidDay,
  amount: 1000,
  currency: 'JPY',
  payee: { externalId: 'p', name: '支払先' },
  extra: null,
  receivedAt: '2026-01-01T00:00:00.000Z',
  contractId: null,
  skipped: false,
  ...over
});

const base = { startedAt: '2024-04-01', amount: 1000, currency: 'JPY' };
const newMonthly: PaymentProposal = {
  kind: 'new',
  cycle: 'monthly',
  ...base,
  endedAt: '2024-09-01',
  paymentIds: [5, 3, 4, 1, 2]
};
const newOngoing: PaymentProposal = { ...newMonthly, endedAt: null } as PaymentProposal;
const newOnce: PaymentProposal = {
  kind: 'new',
  cycle: 'once',
  ...base,
  startedAt: '2024-12-24',
  amount: 3000,
  paymentIds: [9]
};
const extend: PaymentProposal = {
  kind: 'extend',
  cycle: 'monthly',
  contractId: 7,
  startedAt: '2025-01-15',
  amount: 500,
  currency: 'JPY',
  endedAt: null,
  endUpdate: null,
  paymentIds: [20, 21]
};
const end: PaymentProposal = {
  kind: 'end',
  cycle: 'monthly',
  contractId: 8,
  startedAt: '2024-02-10',
  endedAt: '2025-06-10',
  amount: 800,
  currency: 'JPY',
  paymentIds: [30, 31]
};
const review: PaymentProposal = {
  kind: 'review',
  ...base,
  startedAt: '2025-02-03',
  paymentIds: [41, 40, 42],
  contractIds: [2, 1]
};

const payments: PaymentDto[] = [
  ...[1, 2, 3, 4, 5].map((i) => pay(i, `2024-0${i + 3}-01`)),
  pay(9, '2024-12-24', { amount: 3000 }),
  pay(18, '2025-01-15', { amount: 500, contractId: 7 }),
  pay(19, '2025-02-15', { amount: 500, contractId: 7 }),
  pay(20, '2025-03-15', { amount: 500 }),
  pay(21, '2025-04-15', { amount: 500 }),
  pay(30, '2025-04-10', { amount: 800, contractId: 8 }),
  pay(31, '2025-05-10', { amount: 800, contractId: 8 }),
  pay(40, '2025-02-03', { amount: 500 }),
  pay(41, '2025-03-03', { amount: 800 }),
  pay(42, '2025-04-03', { amount: 500 })
];

describe('proposalKey', () => {
  it.each([
    ['new', newMonthly, 'new::1,2,3,4,5'],
    ['extend', extend, 'extend:7:20,21'],
    ['end', end, 'end:8:30,31'],
    ['review（契約 id は昇順）', review, 'review:1+2:40,41,42']
  ] as const)('%s は kind:契約:昇順の決済 id', (_n, p, key) => {
    expect(proposalKey(p)).toBe(key);
  });

  it('決済 id の並びが違っても同じ集合なら同じキー', () => {
    expect(proposalKey({ ...newMonthly, paymentIds: [1, 2, 3, 4, 5] })).toBe(
      proposalKey(newMonthly)
    );
  });
});

describe('proposalTag', () => {
  it.each([
    [newMonthly, '新規'],
    [newOnce, '単発'],
    [extend, '既存の契約に追加'],
    [end, '終了日を入れる'],
    [review, '要確認']
  ] as const)('%#: %s', (p, label) => {
    expect(proposalTag(p)).toBe(label);
  });
});

describe('proposalHeading', () => {
  it.each([
    ['新規の月額（終わりあり）', newMonthly, '2024-04-01 〜 2024-09-01'],
    ['新規の月額（継続中）', newOngoing, '2024-04-01 〜 継続中'],
    ['単発は日付 1 つ', newOnce, '2024-12-24'],
    ['既存に追加は契約の開始日から', extend, '2025-01-15 〜 継続中'],
    ['終了日を入れるは契約の期間（継続中）', end, '2024-02-10 〜 継続中'],
    ['要確認は月の範囲', review, '2025-02 〜 2025-04']
  ] as const)('%s', (_n, p, text) => {
    expect(proposalHeading(p, payments)).toBe(text);
  });
});

describe('proposalSubtitle', () => {
  it.each([
    ['新規の月額', newMonthly, '¥1,000 × 5 回 ・ 月額 ・ 合計 ¥5,000'],
    ['単発', newOnce, '¥3,000 ・ 単発'],
    ['既存に追加は全体の回数と新しい決済の件数', extend, '¥500 × 4 回 ・ うち新しい決済 2 件'],
    ['終了日を入れるは最後の決済日', end, '最後の決済は 2025-05-10'],
    ['要確認は額がちがうとき', review, '決済 3 件 ・ 額が毎回ちがう']
  ] as const)('%s', (_n, p, text) => {
    expect(proposalSubtitle(p, payments)).toBe(text);
  });

  it('通貨が JPY 以外でも既存の金額整形に従う', () => {
    expect(
      proposalSubtitle({ ...newMonthly, currency: 'USD', amount: 5, paymentIds: [1, 2] }, payments)
    ).toBe('$5.00 × 2 回 ・ 月額 ・ 合計 $10.00');
  });

  it('額が 0 でも落ちない（整形が null を返す金額）', () => {
    expect(proposalSubtitle({ ...newMonthly, amount: 0, paymentIds: [1] }, payments)).toContain(
      'JPY 0'
    );
  });
});

describe('pendingPaymentIds（取り込まないに送る分）', () => {
  it('案の決済のうち未取り込み（契約に結ばれていない）ものだけを昇順で返す', () => {
    expect(pendingPaymentIds({ ...extend, paymentIds: [21, 19, 20] }, payments)).toEqual([20, 21]);
    expect(pendingPaymentIds(newMonthly, payments)).toEqual([1, 2, 3, 4, 5]);
  });

  it('取り込み済みだけの案（end）は空', () => {
    expect(pendingPaymentIds(end, payments)).toEqual([]);
  });

  it('応答に無い決済 id は無視する', () => {
    expect(pendingPaymentIds({ ...newMonthly, paymentIds: [1, 999] }, payments)).toEqual([1]);
  });
});

describe('lastPaidDay', () => {
  it('案の決済の最後の決済日', () => {
    expect(lastPaidDay(end, payments)).toBe('2025-05-10');
    expect(lastPaidDay(newMonthly, payments)).toBe('2024-08-01');
  });
  it('決済が見つからなければ null', () => {
    expect(lastPaidDay({ ...newMonthly, paymentIds: [999] }, payments)).toBeNull();
  });
});

describe('canConfirmProposal', () => {
  it.each([
    ['new でプラン未選択は不可', newMonthly, { plan: null }, false],
    ['new でプランがあれば可', newMonthly, { plan: { source: 'master', id: 3 } }, true],
    ['単発もプラン必須', newOnce, { plan: null }, false],
    ['単発でプランがあれば可', newOnce, { plan: { source: 'master', id: 3 } }, true],
    [
      '終わりが開始日より前は不可',
      newMonthly,
      { plan: { source: 'master', id: 3 }, endedAt: '2024-03-31' },
      false
    ],
    [
      '終わりが開始日と同じ日なら 1 日の契約として可',
      newMonthly,
      { plan: { source: 'master', id: 3 }, endedAt: '2024-04-01' },
      true
    ],
    [
      '終わりを空（継続中）にするのは可',
      newMonthly,
      { plan: { source: 'master', id: 3 }, endedAt: null },
      true
    ],
    [
      '開始日を直して終わりより後なら不可',
      newMonthly,
      { plan: { source: 'master', id: 3 }, startedAt: '2024-10-01' },
      false
    ],
    [
      '開始日が日付でなければ不可',
      newMonthly,
      { plan: { source: 'master', id: 3 }, startedAt: '2024-13-40' },
      false
    ],
    ['額が負なら不可', newMonthly, { plan: { source: 'master', id: 3 }, amount: -1 }, false],
    [
      '額が整数でなければ不可',
      newMonthly,
      { plan: { source: 'master', id: 3 }, amount: 10.5 },
      false
    ],
    ['extend はプラン不要で可', extend, { plan: null }, true],
    ['end は可', end, { plan: null }, true],
    ['review は確定できない', review, { plan: { source: 'master', id: 3 } }, false]
  ] as const)('%s', (_n, p, draft, ok) => {
    expect(canConfirmProposal(p, draft, true)).toBe(ok);
  });
});

describe('canConfirmProposal（クリエイターが決まっていないとき）', () => {
  it.each([
    [
      'new（月額）は不可（プランが入っていても）',
      newMonthly,
      { plan: { source: 'master', id: 3 } },
      false
    ],
    ['new（単発）も不可', newOnce, { plan: { source: 'master', id: 3 } }, false],
    ['extend は契約が決まっているので可', extend, { plan: null }, true],
    ['end も可', end, { plan: null }, true],
    ['review は不可のまま', review, { plan: { source: 'master', id: 3 } }, false]
  ] as const)('%s', (_n, p, draft, ok) => {
    expect(canConfirmProposal(p, draft, false)).toBe(ok);
  });
});
