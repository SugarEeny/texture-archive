import { describe, it, expect } from 'vitest';
import {
  aggregateSeriesCredits,
  type SeriesCreditContent,
  type SeriesCreditNames
} from './seriesProfile';

const names: SeriesCreditNames = {
  creators: new Map([
    [1, 'アリス'],
    [2, 'ボブ'],
    [3, 'キャロル']
  ]),
  publishers: new Map([
    [10, '出版A'],
    [11, '出版B']
  ]),
  roles: new Map([
    ['author', '作者'],
    ['illustrator', '作画']
  ])
};

function content(partial: Partial<SeriesCreditContent> = {}): SeriesCreditContent {
  return {
    creatorAssignments: [],
    subscriptionAuthorId: null,
    socialMediaAuthorId: null,
    publisherId: null,
    ...partial
  };
}

describe('aggregateSeriesCredits', () => {
  it('作品が無ければ空', () => {
    expect(aggregateSeriesCredits([], names)).toEqual([]);
  });

  it('購入の作者も author 役割のチップになる', () => {
    const result = aggregateSeriesCredits([content({ purchaseAuthorId: 2 })], names);
    expect(result).toEqual([{ kind: 'creator', id: 2, name: 'ボブ', role: '作者', count: 1 }]);
  });

  it('(クリエイター, 役割) の組ごとに作品数を数え、役割は表示名で返す', () => {
    const result = aggregateSeriesCredits(
      [
        content({ creatorAssignments: [{ creatorId: 1, creatorTypeId: 'author' }] }),
        content({
          creatorAssignments: [
            { creatorId: 1, creatorTypeId: 'author' },
            { creatorId: 1, creatorTypeId: 'illustrator' }
          ]
        })
      ],
      names
    );
    expect(result).toEqual([
      { kind: 'creator', id: 1, name: 'アリス', role: '作者', count: 2 },
      { kind: 'creator', id: 1, name: 'アリス', role: '作画', count: 1 }
    ]);
  });

  it('サブスク / SNS の authorId は author 役割として数え、assignment と重なっても 1 作品 1 回', () => {
    const result = aggregateSeriesCredits(
      [
        content({
          creatorAssignments: [{ creatorId: 1, creatorTypeId: 'author' }],
          subscriptionAuthorId: 1
        }),
        content({ socialMediaAuthorId: 2 })
      ],
      names
    );
    expect(result).toEqual([
      { kind: 'creator', id: 1, name: 'アリス', role: '作者', count: 1 },
      { kind: 'creator', id: 2, name: 'ボブ', role: '作者', count: 1 }
    ]);
  });

  it('件数の多い順、同数は名前順で並べる', () => {
    const result = aggregateSeriesCredits(
      [
        content({ creatorAssignments: [{ creatorId: 3, creatorTypeId: 'author' }] }),
        content({ creatorAssignments: [{ creatorId: 2, creatorTypeId: 'author' }] }),
        content({ creatorAssignments: [{ creatorId: 2, creatorTypeId: 'author' }] }),
        content({ creatorAssignments: [{ creatorId: 1, creatorTypeId: 'author' }] })
      ],
      names
    );
    expect(result.map((c) => c.kind === 'creator' && c.id)).toEqual([2, 1, 3]);
  });

  it('クリエイターは最大 6 個まで', () => {
    const many: SeriesCreditNames = {
      ...names,
      creators: new Map(Array.from({ length: 9 }, (_, i) => [i + 1, `名${i + 1}`]))
    };
    const contents = Array.from({ length: 9 }, (_, i) =>
      content({ creatorAssignments: [{ creatorId: i + 1, creatorTypeId: 'author' }] })
    );
    expect(aggregateSeriesCredits(contents, many)).toHaveLength(6);
  });

  it('出版社はクリエイターの後ろに件数順で並び、クリエイターの上限 6 とは別枠', () => {
    const many: SeriesCreditNames = {
      ...names,
      creators: new Map(Array.from({ length: 7 }, (_, i) => [i + 1, `名${i + 1}`]))
    };
    const contents = Array.from({ length: 7 }, (_, i) =>
      content({
        creatorAssignments: [{ creatorId: i + 1, creatorTypeId: 'author' }],
        publisherId: i === 0 ? 11 : 10
      })
    );
    const result = aggregateSeriesCredits(contents, many);
    expect(result).toHaveLength(8);
    expect(result.slice(6)).toEqual([
      { kind: 'publisher', id: 10, name: '出版A', count: 6 },
      { kind: 'publisher', id: 11, name: '出版B', count: 1 }
    ]);
  });

  it('名前が引けない役割は role: null', () => {
    const result = aggregateSeriesCredits(
      [content({ creatorAssignments: [{ creatorId: 1, creatorTypeId: 'unknown' }] })],
      names
    );
    expect(result[0]).toMatchObject({ kind: 'creator', role: null });
  });
});
