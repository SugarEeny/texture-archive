// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { resolveRecordAmount, toAmount, type MoneyAmountFields } from './moneyAmount';

/** Prisma の Decimal は `toNumber()` を持つオブジェクトで返る（dev.db 実測） */
const decimal = (v: number) => ({ toNumber: () => v });

function fields(over: Partial<MoneyAmountFields> = {}): MoneyAmountFields {
  return { price: 1000, currency: 'JPY', baseAmount: null, baseCurrency: 'JPY', ...over };
}

describe('toAmount', () => {
  it('Prisma の Decimal を数値へ落とす', () => {
    // Decimal をそのまま加算すると valueOf が文字列を返して "01000" になり静かに壊れる
    expect(toAmount(decimal(1000))).toBe(1000);
  });

  it('number / string はそのまま数値として扱う', () => {
    expect(toAmount(1500)).toBe(1500);
    expect(toAmount('2005')).toBe(2005);
  });

  it('null / undefined は null のまま返す（0 に倒さない）', () => {
    expect(toAmount(null)).toBeNull();
    expect(toAmount(undefined)).toBeNull();
  });

  it('数値にならない値は null にする', () => {
    expect(toAmount('あとで')).toBeNull();
    expect(toAmount(Number.NaN)).toBeNull();
    expect(toAmount(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('resolveRecordAmount', () => {
  it('baseAmount があれば基準通貨換算額として優先する', () => {
    expect(resolveRecordAmount(fields({ price: 9.99, currency: 'USD', baseAmount: 1500 }))).toBe(
      1500
    );
  });

  it('baseAmount が無くても通貨が基準通貨と同じなら price を使う', () => {
    // 既存データの大半は baseAmount が null のまま（seed / 旧 UI 経由）
    expect(resolveRecordAmount(fields({ price: 1200, currency: 'JPY', baseCurrency: 'JPY' }))).toBe(
      1200
    );
  });

  it('baseAmount が無く通貨が違うレコードは換算不能として除外する', () => {
    expect(
      resolveRecordAmount(fields({ price: 9.99, currency: 'USD', baseCurrency: 'JPY' }))
    ).toBeNull();
  });

  it('price も baseAmount も無いレコードは null', () => {
    expect(resolveRecordAmount(fields({ price: null }))).toBeNull();
  });
});
