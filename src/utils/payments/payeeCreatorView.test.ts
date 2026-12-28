import { describe, expect, it } from 'vitest';
import type { PaymentProposalsResponse } from '../../services/api/inboxPaymentsApi';
import { describeSelectedCreator } from './payeeCreatorView';

type Data = Pick<PaymentProposalsResponse, 'creator' | 'match' | 'creatorCandidates'>;

const data = (over: Partial<Data> = {}): Data => ({
  creator: null,
  match: null,
  creatorCandidates: [],
  ...over
});
const master = [
  { id: 7, name: '佐藤花子', distinguishingText: '声優' },
  { id: 8, name: '鈴木一郎', distinguishingText: null }
];

describe('describeSelectedCreator', () => {
  it.each([
    ['未選択は null と「未対応」', null, data(), null, '未対応'],
    [
      'サーバーが覚えた対応で解決した人',
      5,
      data({ creator: { id: 5, name: '山田太郎' }, match: 'remembered' }),
      { id: 5, label: '山田太郎' },
      '覚えた対応'
    ],
    [
      'サーバーが名前で解決した人',
      5,
      data({ creator: { id: 5, name: '山田太郎' }, match: 'name' }),
      { id: 5, label: '山田太郎' },
      '名前で一致'
    ],
    [
      '人が選び直した（解決と別）人は「選択済み」。候補から表示名',
      9,
      data({
        creator: { id: 5, name: '山田太郎' },
        match: 'remembered',
        creatorCandidates: [{ id: 9, name: '別人', distinguishingText: '同人', via: 'alias' }]
      }),
      { id: 9, label: '別人（同人）' },
      '選択済み'
    ],
    [
      '候補に無ければマスタから（区別用テキスト付き）',
      7,
      data(),
      { id: 7, label: '佐藤花子（声優）' },
      '選択済み'
    ],
    ['どこにも無ければ #id', 99, data(), { id: 99, label: '#99' }, '選択済み']
  ] as const)('%s', (_n, id, d, selected, tag) => {
    expect(describeSelectedCreator(id, d, master)).toEqual({ selected, tag });
  });

  it('応答がまだ無い間（data が null）も選んだ人を引ける', () => {
    expect(describeSelectedCreator(8, null, master)).toEqual({
      selected: { id: 8, label: '鈴木一郎' },
      tag: '選択済み'
    });
    expect(describeSelectedCreator(null, null, master)).toEqual({ selected: null, tag: '未対応' });
  });
});
