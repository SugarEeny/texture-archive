import { describe, expect, it } from 'vitest';
import { getContentMetaValues } from './contentMetaValues';

const base = {
  price: null,
  currency: undefined,
  subscriptionTier: undefined,
  score: null,
  addedAt: null,
  deletedAt: null
};

describe('getContentMetaValues', () => {
  it('subscriptionTier が価格より優先される', () => {
    const v = getContentMetaValues({ ...base, price: 1000, subscriptionTier: 'ゴールド' });
    expect(v.priceText).toBe('ゴールド');
  });

  it('価格は通貨つきで整形される', () => {
    expect(getContentMetaValues({ ...base, price: 1000, currency: 'JPY' }).priceText).toBe(
      '¥1,000'
    );
  });

  it('price が null なら priceText も null', () => {
    expect(getContentMetaValues(base).priceText).toBeNull();
  });

  it('score の null をそのまま返し、数値もそのまま返す', () => {
    expect(getContentMetaValues(base).score).toBeNull();
    expect(getContentMetaValues({ ...base, score: 4 }).score).toBe(4);
  });

  it('deletedAt があれば deleted（addedAt より優先）', () => {
    const v = getContentMetaValues({
      ...base,
      addedAt: '2024-01-02T00:00:00.000Z',
      deletedAt: '2024-03-04T00:00:00.000Z'
    });
    expect(v.date?.kind).toBe('deleted');
    expect(v.date?.text).toBeTruthy();
  });

  it('addedAt だけなら added', () => {
    const v = getContentMetaValues({ ...base, addedAt: '2024-01-02T00:00:00.000Z' });
    expect(v.date?.kind).toBe('added');
  });

  it('両方 null なら date は null', () => {
    expect(getContentMetaValues(base).date).toBeNull();
  });
});
