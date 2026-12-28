import { describe, it, expect } from 'vitest';
import { formatAmountWithCode, formatPriceWithCurrency } from './formatPrice';

describe('formatPriceWithCurrency', () => {
  it('null を渡すと null を返す', () => {
    expect(formatPriceWithCurrency(null)).toBeNull();
  });

  it('undefined を渡すと null を返す', () => {
    expect(formatPriceWithCurrency(undefined)).toBeNull();
  });

  it('0 を渡すと null を返す（表示不要）', () => {
    expect(formatPriceWithCurrency(0)).toBeNull();
  });

  it('JPY 通貨は ¥ + カンマ区切り', () => {
    expect(formatPriceWithCurrency(1500, 'JPY')).toBe('¥1,500');
  });

  it('通貨省略時は JPY として ¥ 表示', () => {
    expect(formatPriceWithCurrency(980)).toBe('¥980');
  });

  it('USD は $ + 小数2桁', () => {
    expect(formatPriceWithCurrency(9.99, 'USD')).toBe('$9.99');
  });

  it('EUR は € + 小数2桁', () => {
    expect(formatPriceWithCurrency(12.5, 'EUR')).toBe('€12.50');
  });

  it('未知通貨コードは ISO コードを前置', () => {
    expect(formatPriceWithCurrency(100, 'GBP')).toBe('GBP 100');
  });

  it('文字列 Decimal (PriceRecord 由来) も変換', () => {
    expect(formatPriceWithCurrency('1980.00', 'JPY')).toBe('¥1,980');
  });

  it('文字列の null 文字列は null を返す', () => {
    expect(formatPriceWithCurrency('', 'JPY')).toBeNull();
  });

  it('NaN になる文字列は null を返す', () => {
    expect(formatPriceWithCurrency('abc', 'JPY')).toBeNull();
  });
});

describe('formatAmountWithCode', () => {
  it('JPY は整数で桁区切りを付ける', () => {
    expect(formatAmountWithCode(1188, 'JPY')).toBe('1,188 JPY');
  });

  it('0 も「0 JPY」と出す（未設定扱いにしない）', () => {
    expect(formatAmountWithCode(0, 'JPY')).toBe('0 JPY');
  });

  it('USD は小数 2 桁にそろえる（5 → 5.00、3.5 → 3.50）', () => {
    expect(formatAmountWithCode(5, 'USD')).toBe('5.00 USD');
    expect(formatAmountWithCode(3.5, 'USD')).toBe('3.50 USD');
    expect(formatAmountWithCode(1234.5, 'USD')).toBe('1,234.50 USD');
  });

  it('3 桁の通貨（KWD）は 3 桁で出す', () => {
    expect(formatAmountWithCode(1.5, 'KWD')).toBe('1.500 KWD');
  });
});
