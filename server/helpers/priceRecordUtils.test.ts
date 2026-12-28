// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { isValidPriceType, isValidCurrencyCode, buildPriceRecordData } from './priceRecordUtils';

describe('isValidPriceType', () => {
  it('"paid" は有効', () => {
    expect(isValidPriceType('paid')).toBe(true);
  });

  it('"list" は有効', () => {
    expect(isValidPriceType('list')).toBe(true);
  });

  it('未知の文字列は無効', () => {
    expect(isValidPriceType('unknown')).toBe(false);
  });

  it('空文字は無効', () => {
    expect(isValidPriceType('')).toBe(false);
  });
});

describe('isValidCurrencyCode', () => {
  it('JPY は有効', () => {
    expect(isValidCurrencyCode('JPY')).toBe(true);
  });

  it('USD は有効', () => {
    expect(isValidCurrencyCode('USD')).toBe(true);
  });

  it('EUR は有効', () => {
    expect(isValidCurrencyCode('EUR')).toBe(true);
  });

  it('小文字は無効（ISO 4217 は大文字3文字）', () => {
    expect(isValidCurrencyCode('jpy')).toBe(false);
  });

  it('2文字は無効', () => {
    expect(isValidCurrencyCode('JP')).toBe(false);
  });

  it('4文字は無効', () => {
    expect(isValidCurrencyCode('JPYY')).toBe(false);
  });

  it('空文字は無効', () => {
    expect(isValidCurrencyCode('')).toBe(false);
  });
});

describe('buildPriceRecordData', () => {
  it('必須フィールドのみで組み立てられる', () => {
    const result = buildPriceRecordData({
      contentId: 1,
      priceType: 'paid',
      price: 880,
      currency: 'JPY'
    });
    expect(result).toMatchObject({
      contentId: 1,
      priceType: 'paid',
      price: 880,
      currency: 'JPY',
      baseCurrency: 'JPY'
    });
  });

  it('price が null のとき baseAmount も null になる', () => {
    const result = buildPriceRecordData({
      contentId: 1,
      priceType: 'list',
      price: null,
      currency: 'JPY'
    });
    expect(result.price).toBeNull();
    expect(result.baseAmount).toBeNull();
  });

  it('currency が JPY のとき baseAmount は price と同じ', () => {
    const result = buildPriceRecordData({
      contentId: 1,
      priceType: 'paid',
      price: 1200,
      currency: 'JPY'
    });
    expect(result.baseAmount).toBe(1200);
    expect(result.baseCurrency).toBe('JPY');
  });

  it('currency が JPY 以外のとき baseAmount は null（未換算）', () => {
    const result = buildPriceRecordData({
      contentId: 1,
      priceType: 'paid',
      price: 9.99,
      currency: 'USD'
    });
    expect(result.baseAmount).toBeNull();
    expect(result.baseCurrency).toBe('JPY');
  });

  it('baseAmount を手動入力した場合は自動計算より優先される', () => {
    const result = buildPriceRecordData({
      contentId: 1,
      priceType: 'paid',
      price: 9.99,
      currency: 'USD',
      baseAmount: 1500
    });
    expect(result.baseAmount).toBe(1500);
    expect(result.baseCurrency).toBe('JPY');
  });

  it('JPY でも baseAmount を手動入力した場合はそちらを使う', () => {
    const result = buildPriceRecordData({
      contentId: 1,
      priceType: 'paid',
      price: 880,
      currency: 'JPY',
      baseAmount: 900
    });
    expect(result.baseAmount).toBe(900);
  });
});
