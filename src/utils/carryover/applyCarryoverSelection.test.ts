import { describe, expect, it } from 'vitest';
import { applyCarryoverSelection } from './applyCarryoverSelection';
import type { CarryoverFieldId, CarryoverRow } from './carryoverTypes';
import type { CarryoverCandidate, CarryoverValues } from '../../services/api/carryoverApi';

function makeCandidate(values: Partial<CarryoverValues> = {}): CarryoverCandidate {
  return {
    contentId: 1,
    title: 'ダンジョン飯 2',
    thumbnailUrl: null,
    score: 1,
    values: {
      creators: [{ id: 10, name: '九井諒子', roleId: 'author' }],
      tags: [{ id: 20, name: 'ファンタジー', primaryParentTitle: 'ジャンル' }],
      seriesName: 'ダンジョン飯',
      publisher: { id: 7, name: 'さんぷる社' },
      author: { id: 8, name: '九井諒子' },
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      platform: { id: 5, type: 'purchase' },
      ...values
    }
  };
}

/** field だけが意味を持つのでラベル類はダミーで良い */
function rowsFor(fields: readonly CarryoverFieldId[]): CarryoverRow[] {
  return fields.map((field) => ({
    field,
    label: field,
    nextLabel: 'x',
    currentLabel: '',
    defaultChecked: true
  }));
}

describe('applyCarryoverSelection', () => {
  it('チェックが1つも無ければ空オブジェクト', () => {
    const patch = applyCarryoverSelection(
      makeCandidate(),
      rowsFor(['creators', 'tags', 'seriesName']),
      new Set()
    );

    expect(patch).toEqual({});
  });

  it('チェックした項目だけをパッチに含める', () => {
    const patch = applyCarryoverSelection(
      makeCandidate(),
      rowsFor(['seriesName', 'contentTypeId', 'maturityRatingId']),
      new Set<CarryoverFieldId>(['seriesName', 'maturityRatingId'])
    );

    expect(patch).toEqual({ seriesName: 'ダンジョン飯', maturityRatingId: 'all' });
  });

  it('rows に無い field はチェックされていても無視する', () => {
    // 受け取れない項目（別種別の publisher 等）が紛れ込まないための最後の砦
    const patch = applyCarryoverSelection(
      makeCandidate(),
      rowsFor(['seriesName']),
      new Set<CarryoverFieldId>(['seriesName', 'publisher', 'platformId', 'contentTypeId'])
    );

    expect(patch).toEqual({ seriesName: 'ダンジョン飯' });
  });

  it('creators / tags はフォーム側の形へ写して丸ごと置き換える', () => {
    const patch = applyCarryoverSelection(
      makeCandidate({
        creators: [
          { id: 10, name: '九井諒子', roleId: 'author' },
          { id: 11, name: '山田太郎', roleId: 'illust' }
        ],
        tags: [
          { id: 20, name: 'ファンタジー', primaryParentTitle: 'ジャンル' },
          { id: 21, name: 'グルメ', primaryParentTitle: null }
        ]
      }),
      rowsFor(['creators', 'tags']),
      new Set<CarryoverFieldId>(['creators', 'tags'])
    );

    expect(patch).toEqual({
      creators: [
        { id: 10, name: '九井諒子', roleId: 'author' },
        { id: 11, name: '山田太郎', roleId: 'illust' }
      ],
      tags: [
        { id: 20, name: 'ファンタジー', primaryParentTitle: 'ジャンル' },
        { id: 21, name: 'グルメ', primaryParentTitle: null }
      ]
    });
  });

  it('publisher / author は id 付きのまま、platformId は number で入る', () => {
    const patch = applyCarryoverSelection(
      makeCandidate(),
      rowsFor(['publisher', 'author', 'platformId']),
      new Set<CarryoverFieldId>(['publisher', 'author', 'platformId'])
    );

    expect(patch).toEqual({
      publisher: { id: 7, name: 'さんぷる社' },
      author: { id: 8, name: '九井諒子' },
      platformId: 5
    });
  });

  // 逆の種類の持ち主の行は既定 OFF。チェックしない限り持ち主の側を切り替えない
  it('チェックしていない author 行は反映しない', () => {
    const patch = applyCarryoverSelection(
      makeCandidate(),
      rowsFor(['author']),
      new Set<CarryoverFieldId>()
    );

    expect(patch).toEqual({});
  });
});
