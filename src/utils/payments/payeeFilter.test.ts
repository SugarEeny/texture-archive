import { describe, expect, it } from 'vitest';
import type { PayeeListItem } from '../../../server/helpers/inbox/payments/paymentDtoTypes';
import {
  PAYEE_DETAIL_OPTIONS,
  matchesNameQuery,
  payeeRowTag,
  platformOptions
} from './payeeFilter';

const payee = (over: Partial<PayeeListItem> = {}): PayeeListItem => ({
  platformId: 1,
  platform: 'サンプル支援サイト',
  payeeExternalId: 'pay-1',
  payeeName: '山田太郎',
  pendingCount: 2,
  importedCount: 0,
  latestPaidDay: '2026-03-01',
  open: { new: 1, extend: 0, review: 0, end: 0 },
  creator: null,
  match: null,
  ...over
});

describe('支払先のキーと ?payee= の往復', () => {
  const { parse, serialize, keyOf, param } = PAYEE_DETAIL_OPTIONS;

  it('param は payee、keyOf は <platformId>:<externalId>', () => {
    expect(param).toBe('payee');
    expect(keyOf(payee())).toBe('1:pay-1');
    expect(keyOf(payee({ platformId: 12, payeeExternalId: 'a/b' }))).toBe('12:a/b');
  });

  it.each([
    ['ふつう', 'pay-1'],
    ['/ と空白', 'a/b c'],
    ['日本語', '山田太郎'],
    ['& = ? % #', 'x&y=1?z%20#'],
    [': を含む', 'a:b:c']
  ] as const)('serialize → parse で元のキーに戻る（%s）', (_n, externalId) => {
    const key = `7:${externalId}`;
    expect(parse(serialize(key))).toBe(key);
  });

  it('serialize は externalId だけを encodeURIComponent する', () => {
    expect(serialize('7:a/b c')).toBe('7:a%2Fb%20c');
  });

  it('URLSearchParams を通しても戻る（実際の URL の往復）', () => {
    const key = '3:山田/太郎 &x';
    const q = new URLSearchParams({ payee: serialize(key) });
    expect(parse(new URLSearchParams(q.toString()).get('payee'))).toBe(key);
  });

  it.each([
    ['null', null],
    ['空', ''],
    ['プラットフォームが数値でない', 'x:abc'],
    ['区切りが無い', '12'],
    ['externalId が空', '1:'],
    ['壊れたパーセントエンコード', '1:%E3%81']
  ] as const)('壊れた値は null（%s）', (_n, raw) => {
    expect(parse(raw)).toBeNull();
  });
});

describe('platformOptions', () => {
  it('支払先から重複なしで、名前順に選択肢を作る', () => {
    const items = [
      payee({ platformId: 2, platform: 'B サイト' }),
      payee({ platformId: 1, platform: 'A サイト' }),
      payee({ platformId: 2, platform: 'B サイト', payeeExternalId: 'x' })
    ];
    expect(platformOptions(items)).toEqual([
      { id: 1, name: 'A サイト' },
      { id: 2, name: 'B サイト' }
    ]);
  });
  it('空なら空', () => {
    expect(platformOptions([])).toEqual([]);
  });
});

describe('matchesNameQuery', () => {
  it('空・空白だけは当たり、一致しなければ外れる', () => {
    expect(matchesNameQuery('abc', '')).toBe(true);
    expect(matchesNameQuery('abc', '  ')).toBe(true);
    expect(matchesNameQuery('abc', 'x')).toBe(false);
  });
});

describe('payeeRowTag', () => {
  it.each([
    ['覚えた対応', 'remembered', '覚えた対応'],
    ['名前で一致', 'name', '名前で一致'],
    ['対応なし（候補 2 件以上で未選択も含む）', null, '未対応']
  ] as const)('%s', (_n, match, label) => {
    expect(payeeRowTag(payee({ match }))).toBe(label);
  });
});
