import { describe, it, expect } from 'vitest';
import { buildPricePreset } from './buildPricePreset';
import type { CollectedPurchase } from '../../services/api/inboxApi';

function purchase(overrides: Partial<CollectedPurchase> = {}): CollectedPurchase {
  return {
    purchasedAt: '2026-03-01T13:24:00+09:00',
    price: 1188,
    currency: 'JPY',
    linked: false,
    ...overrides
  };
}

describe('buildPricePreset', () => {
  it('購入だけなら購入価格・購入日・出所が載る', () => {
    const row = purchase();
    const preset = buildPricePreset({ key: 1, purchase: row });
    expect(preset?.key).toBe(1);
    expect(preset?.currency).toBe('JPY');
    expect(preset?.paidPrice).toBe('1188');
    expect(preset?.listPrice).toBeUndefined();
    // 欄の形（'YYYY-MM-DD HH:mm[:ss[.SSS]]'・ローカル時刻）。実行環境の TZ に依らず、
    // 同じ時点を指していることで検証する
    expect(preset?.acquiredAt).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(new Date(String(preset?.acquiredAt).replace(' ', 'T')).getTime()).toBe(
      new Date(row.purchasedAt).getTime()
    );
    // 注記のラベルは同じ日付をスラッシュ区切りで出す
    expect(preset?.fromPurchase).toEqual({
      purchasedAtLabel: String(preset?.acquiredAt).slice(0, 10).replace(/-/g, '/')
    });
  });

  // 拡張は秒まで送る。欄を通るときに落とすと、記録される購入日の秒・ミリ秒が消える
  it('購入日の秒・ミリ秒を落とさない', () => {
    const row = purchase({ purchasedAt: '2026-03-01T13:24:05.123+09:00' });
    const preset = buildPricePreset({ key: 1, purchase: row });
    expect(preset?.acquiredAt).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:05\.123$/);
    expect(new Date(String(preset?.acquiredAt).replace(' ', 'T')).getTime()).toBe(
      new Date(row.purchasedAt).getTime()
    );
  });

  // 時刻を出さないサイトの購入日。欄に時刻を作らないので、保存すると価格記録も時刻不明になる
  it('購入日が日付だけなら欄にも日付だけを入れる', () => {
    const preset = buildPricePreset({ key: 1, purchase: purchase({ purchasedAt: '2026-03-01' }) });
    expect(preset?.acquiredAt).toBe('2026-03-01');
    expect(preset?.fromPurchase).toEqual({ purchasedAtLabel: '2026/03/01' });
  });

  it('定価だけなら定価と通貨だけが載る（従来の取り込み）', () => {
    const preset = buildPricePreset({ key: 2, listPrice: { price: 1320, currency: 'JPY' } });
    expect(preset).toEqual({ key: 2, currency: 'JPY', listPrice: '1320' });
  });

  it('通貨が同じなら定価と購入価格の両方を載せる', () => {
    const preset = buildPricePreset({
      key: 3,
      listPrice: { price: 1320, currency: 'JPY' },
      purchase: purchase()
    });
    expect(preset?.listPrice).toBe('1320');
    expect(preset?.paidPrice).toBe('1188');
  });

  // 通貨の欄は1つしか無い。実際に支払った額の通貨を採り、食い違う定価は載せない
  it('通貨が食い違うなら購入を採り、定価は載せない', () => {
    const preset = buildPricePreset({
      key: 4,
      listPrice: { price: 12, currency: 'USD' },
      purchase: purchase()
    });
    expect(preset?.currency).toBe('JPY');
    expect(preset?.listPrice).toBeUndefined();
  });

  // 欄が持たない通貨は入れられない。購入価格は流し込まず attach に任せる
  it('購入の通貨が欄に無ければ購入は載せず、定価だけ載せる', () => {
    const preset = buildPricePreset({
      key: 5,
      listPrice: { price: 1320, currency: 'JPY' },
      purchase: purchase({ currency: 'EUR' })
    });
    expect(preset).toEqual({ key: 5, currency: 'JPY', listPrice: '1320' });
  });

  it('どちらも無ければ null（欄に触らない）', () => {
    expect(buildPricePreset({ key: 7 })).toBeNull();
  });
});
