// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { currencyFractionDigits, fitsCurrencyDigits, amountDigitsMessage } from './currencyAmount';

describe('currencyFractionDigits', () => {
  it.each([
    ['JPY', 0],
    ['USD', 2],
    ['KWD', 3]
  ])('%s は %i 桁', (c, d) => expect(currencyFractionDigits(c)).toBe(d));
});

describe('fitsCurrencyDigits', () => {
  it.each([
    [3.5, 'USD', true],
    [5, 'USD', true],
    [3.55, 'USD', true],
    [3.555, 'USD', false],
    [1.005, 'USD', false],
    [0.1 + 0.2, 'USD', false],
    [1188, 'JPY', true],
    [1188.0, 'JPY', true],
    [500.5, 'JPY', false],
    [1.234, 'KWD', true],
    [1.2345, 'KWD', false],
    [Number.NaN, 'USD', false]
  ])('%s %s -> %s', (n, c, ok) => expect(fitsCurrencyDigits(n, c)).toBe(ok));
});

describe('amountDigitsMessage', () => {
  it('桁数 0 は整数、それ以外は桁数を言う', () => {
    expect(amountDigitsMessage('plans[].fee', 'JPY')).toBe(
      'plans[].fee は JPY では整数で指定してください'
    );
    expect(amountDigitsMessage('plans[].fee', 'USD')).toBe(
      'plans[].fee は USD では小数 2 桁までで指定してください'
    );
  });

  it('日本語の項目名には空白を挟まない（「月額は」）', () => {
    expect(amountDigitsMessage('月額', 'USD')).toBe(
      '月額は USD では小数 2 桁までで指定してください'
    );
  });
});
