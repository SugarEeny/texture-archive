// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { PAYMENT_LIMITS, paymentsEnvelopeSchema, toPaidDay } from './paymentsSchema';

/** 最小限の有効な決済 1 件。各テストで必要なキーだけ上書きする（実在のサービス名は書かない） */
function payment(over: Record<string, unknown> = {}) {
  return {
    paymentId: 'PAY-0001',
    paidAt: '2026-03-01T13:24:00+09:00',
    amount: 500,
    currency: 'JPY',
    payee: { externalId: 'creator-1', name: '支払先A' },
    ...over
  };
}

function body(over: Record<string, unknown> = {}) {
  return { platform: 'example-store', payments: [payment()], ...over };
}

function messages(input: unknown): string[] {
  const r = paymentsEnvelopeSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
}

describe('paymentsEnvelopeSchema 正常系', () => {
  it('最小限の本文を受理する', () => {
    const parsed = paymentsEnvelopeSchema.parse(body());
    expect(parsed.platform).toBe('example-store');
    expect(parsed.payments).toHaveLength(1);
    expect(parsed.payments[0]).toMatchObject({ paymentId: 'PAY-0001', amount: 500 });
  });

  it('空の配列を許す（履歴が 0 件のページも投函できる）', () => {
    expect(paymentsEnvelopeSchema.parse(body({ payments: [] })).payments).toEqual([]);
  });

  it('extra は任意で、文字列と数値を持てる', () => {
    const parsed = paymentsEnvelopeSchema.parse(
      body({ payments: [payment({ extra: { method: 'card', installments: 1 } })] })
    );
    expect(parsed.payments[0].extra).toEqual({ method: 'card', installments: 1 });
  });

  it('amount は 0 を許す', () => {
    expect(
      paymentsEnvelopeSchema.safeParse(body({ payments: [payment({ amount: 0 })] })).success
    ).toBe(true);
  });
});

describe('paymentsEnvelopeSchema strict', () => {
  it('本文の未知キーは 400', () => {
    expect(paymentsEnvelopeSchema.safeParse(body({ unknown: 1 })).success).toBe(false);
  });

  it('決済・支払先の未知キーも 400', () => {
    expect(
      paymentsEnvelopeSchema.safeParse(body({ payments: [payment({ foo: 1 })] })).success
    ).toBe(false);
    expect(
      paymentsEnvelopeSchema.safeParse(
        body({ payments: [payment({ payee: { externalId: 'a', name: 'b', url: 'x' } })] })
      ).success
    ).toBe(false);
  });
});

describe('paymentsEnvelopeSchema 件数', () => {
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => payment({ paymentId: `PAY-${i}` }));

  it('1,000 件で通り 1,001 件で落ちる', () => {
    expect(PAYMENT_LIMITS.payments).toBe(1000);
    expect(paymentsEnvelopeSchema.safeParse(body({ payments: many(1000) })).success).toBe(true);
    expect(paymentsEnvelopeSchema.safeParse(body({ payments: many(1001) })).success).toBe(false);
  });

  it('同じ投函の中の paymentId の重複は 400（重複した id を示す）', () => {
    const msgs = messages(
      body({ payments: [payment(), payment({ paymentId: 'PAY-0002' }), payment()] })
    );
    expect(msgs.some((m) => m.includes('PAY-0001'))).toBe(true);
  });

  it('trim・NFC 後に同じになる paymentId も重複として扱う', () => {
    const msgs = messages(
      body({ payments: [payment({ paymentId: '\u00e9' }), payment({ paymentId: ' e\u0301 ' })] })
    );
    expect(msgs.length).toBeGreaterThan(0);
  });
});

describe('paymentsEnvelopeSchema 文字列', () => {
  it('paymentId / payee は trim + NFC し、空は不可', () => {
    const parsed = paymentsEnvelopeSchema.parse(
      body({
        payments: [
          payment({ paymentId: ' e\u0301 ', payee: { externalId: ' x ', name: ' \u30ab\u3099 ' } })
        ]
      })
    );
    expect(parsed.payments[0].paymentId).toBe('\u00e9');
    expect(parsed.payments[0].payee).toEqual({ externalId: 'x', name: '\u30ac' });
    expect(
      paymentsEnvelopeSchema.safeParse(body({ payments: [payment({ paymentId: '  ' })] })).success
    ).toBe(false);
    expect(
      paymentsEnvelopeSchema.safeParse(
        body({ payments: [payment({ payee: { externalId: '', name: 'a' } })] })
      ).success
    ).toBe(false);
    expect(
      paymentsEnvelopeSchema.safeParse(
        body({ payments: [payment({ payee: { externalId: 'a', name: ' ' } })] })
      ).success
    ).toBe(false);
  });

  it('長さの上限は短い欄と同じ（200 で通り 201 で落ちる）', () => {
    const at = (n: number) =>
      paymentsEnvelopeSchema.safeParse(body({ payments: [payment({ paymentId: 'a'.repeat(n) })] }))
        .success;
    expect(at(200)).toBe(true);
    expect(at(201)).toBe(false);
    expect(
      paymentsEnvelopeSchema.safeParse(
        body({ payments: [payment({ payee: { externalId: 'a', name: 'n'.repeat(201) } })] })
      ).success
    ).toBe(false);
  });
});

describe('paymentsEnvelopeSchema paidAt', () => {
  const ok = (paidAt: unknown) =>
    paymentsEnvelopeSchema.safeParse(body({ payments: [payment({ paidAt })] })).success;

  it('オフセット付き（Z / +09:00）を受け、オフセット無しは 400', () => {
    expect(ok('2026-03-01T13:24:00+09:00')).toBe(true);
    expect(ok('2026-03-01T04:24:00Z')).toBe(true);
    expect(ok('2026-03-01T13:24:00')).toBe(false);
    expect(ok('2026-03-01')).toBe(false);
    expect(ok('not a date')).toBe(false);
  });
});

describe('paymentsEnvelopeSchema amount', () => {
  const ok = (amount: unknown) =>
    paymentsEnvelopeSchema.safeParse(body({ payments: [payment({ amount })] })).success;

  it('負・小数・数値以外は 400', () => {
    expect(ok(-1)).toBe(false);
    expect(ok(500.5)).toBe(false);
    expect(ok('500')).toBe(false);
    expect(ok(Number.NaN)).toBe(false);
    expect(ok(1)).toBe(true);
  });
});

describe('paymentsEnvelopeSchema amount の桁数（通貨と組）', () => {
  const ok = (amount: number, currency: string) =>
    paymentsEnvelopeSchema.safeParse(body({ payments: [payment({ amount, currency })] })).success;

  it('USD 3.5 は通り、USD 3.555 / JPY 500.5 は弾き、JPY 500 は通る', () => {
    expect(ok(3.5, 'USD')).toBe(true);
    expect(ok(3.555, 'USD')).toBe(false);
    expect(ok(500.5, 'JPY')).toBe(false);
    expect(ok(500, 'JPY')).toBe(true);
  });
});

describe('paymentsEnvelopeSchema currency', () => {
  const parse = (currency: unknown) =>
    paymentsEnvelopeSchema.safeParse(body({ payments: [payment({ currency })] }));

  it('小文字は大文字へ寄せ、¥ や不正なコードは 400', () => {
    const r = parse('jpy');
    expect(r.success && r.data.payments[0].currency).toBe('JPY');
    expect(parse('¥').success).toBe(false);
    expect(parse('ZZZ1').success).toBe(false);
    expect(parse(undefined).success).toBe(false);
  });
});

describe('paymentsEnvelopeSchema extra の上限', () => {
  const ok = (extra: unknown) =>
    paymentsEnvelopeSchema.safeParse(body({ payments: [payment({ extra })] })).success;
  const keys = (n: number) =>
    Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, 'v']));

  it('キーは 20 個まで', () => {
    expect(ok(keys(20))).toBe(true);
    expect(ok(keys(21))).toBe(false);
  });

  it('値の文字列は 200 文字まで・キー名は上限あり', () => {
    expect(ok({ a: 'x'.repeat(200) })).toBe(true);
    expect(ok({ a: 'x'.repeat(201) })).toBe(false);
    expect(ok({ ['k'.repeat(PAYMENT_LIMITS.extraKeyLength + 1)]: 'v' })).toBe(false);
  });

  it('全体の大きさにも上限がある（1 件あたりの最悪値を抑える）', () => {
    // 20 キー × 値 200 文字は個々の上限内だが、合計が上限を超える
    const big = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [`k${i}`, 'x'.repeat(200)])
    );
    expect(ok(big)).toBe(false);
  });

  it('配列・真偽値・入れ子は不可', () => {
    expect(ok({ a: ['x'] })).toBe(false);
    expect(ok({ a: true })).toBe(false);
    expect(ok({ a: { b: 1 } })).toBe(false);
  });
});

describe('toPaidDay', () => {
  it('送られた文字列の先頭 10 文字（そのオフセットでの日付）', () => {
    expect(toPaidDay('2026-03-01T00:30:00+09:00')).toBe('2026-03-01');
    expect(toPaidDay('2026-03-01T23:30:00-05:00')).toBe('2026-03-01');
  });

  it('Z なら UTC の日付', () => {
    expect(toPaidDay('2026-02-28T23:59:59Z')).toBe('2026-02-28');
  });
});

describe('paymentsEnvelopeSchema platformType', () => {
  it('省略できる（更新前の拡張を弾かない）', () => {
    expect(paymentsEnvelopeSchema.safeParse(body()).success).toBe(true);
  });

  it.each(['purchase', 'subscription', 'social_media'])('%s を受理する', (platformType) => {
    expect(paymentsEnvelopeSchema.parse(body({ platformType })).platformType).toBe(platformType);
  });

  it('表に無い値・文字列以外は拒否する', () => {
    expect(messages(body({ platformType: 'shop' }))).toHaveLength(1);
    expect(messages(body({ platformType: 1 })).length).toBeGreaterThan(0);
  });
});
