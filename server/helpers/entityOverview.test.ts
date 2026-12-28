// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  aggregateCreatorOverview,
  aggregatePublisherOverview,
  aggregateCreatorRoleBreakdown,
  aggregateSeriesOverview,
  aggregateTagOverview,
  aggregateCreatorUsage,
  aggregatePublisherUsage,
  aggregateSeriesUsage,
  type OverviewContent,
  type PublisherOverviewContent,
  type SeriesOverviewContent,
  type SeriesUsageContent,
  type UsageCountContent
} from './entityOverview';

function usageContent(overrides: Partial<UsageCountContent> = {}): UsageCountContent {
  return {
    contentTypeId: 'manga',
    creatorAssignments: [],
    subscriptionAuthorId: null,
    socialMediaAuthorId: null,
    publisherId: null,
    ...overrides
  };
}

function creatorContent(overrides: Partial<OverviewContent> = {}): OverviewContent {
  return {
    id: 1,
    contentTypeId: 'manga',
    thumbnailUrl: '/api/media/1/thumbnail',
    maturityRatingId: null,
    creatorAssignments: [],
    subscriptionAuthorId: null,
    socialMediaAuthorId: null,
    ...overrides
  };
}

describe('aggregateCreatorOverview', () => {
  it('assignment 経由のクリエイターを contentCount:1 で集計する', () => {
    const contents = [
      creatorContent({ id: 1, creatorAssignments: [{ creatorId: 10, creatorTypeId: 'author' }] })
    ];
    const result = aggregateCreatorOverview(contents);
    expect(result.get(10)).toEqual({
      contentCount: 1,
      thumbnails: [
        {
          contentId: 1,
          contentTypeId: 'manga',
          thumbnailUrl: '/api/media/1/thumbnail',
          maturityRatingId: null
        }
      ]
    });
  });

  it('同一作品に同じクリエイターが複数ロールで紐づいていても2重計上しない', () => {
    const contents = [
      creatorContent({
        id: 1,
        creatorAssignments: [
          { creatorId: 10, creatorTypeId: 'author' },
          { creatorId: 10, creatorTypeId: 'illust' }
        ]
      })
    ];
    const result = aggregateCreatorOverview(contents);
    expect(result.get(10)?.contentCount).toBe(1);
  });

  it('サブスク/SNS の authorId も集計対象に含める', () => {
    const contents = [
      creatorContent({ id: 1, subscriptionAuthorId: 20 }),
      creatorContent({ id: 2, socialMediaAuthorId: 20 })
    ];
    const result = aggregateCreatorOverview(contents);
    expect(result.get(20)?.contentCount).toBe(2);
  });

  it('購入の作者の authorId も集計対象に含める', () => {
    const result = aggregateCreatorOverview([creatorContent({ id: 1, purchaseAuthorId: 21 })]);
    expect(result.get(21)?.contentCount).toBe(1);
  });

  it('代表サムネは10件で打ち切るが contentCount は全件数える', () => {
    const ids = Array.from({ length: 11 }, (_, i) => i + 1);
    const contents = ids.map((id) =>
      creatorContent({ id, creatorAssignments: [{ creatorId: 30, creatorTypeId: 'author' }] })
    );
    const result = aggregateCreatorOverview(contents);
    expect(result.get(30)?.contentCount).toBe(11);
    expect(result.get(30)?.thumbnails).toHaveLength(10);
    expect(result.get(30)?.thumbnails.map((t) => t.contentId)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10
    ]);
  });

  it('代表サムネに maturityRatingId を含める', () => {
    const contents = [
      creatorContent({
        id: 1,
        maturityRatingId: 'r18',
        creatorAssignments: [{ creatorId: 30, creatorTypeId: 'author' }]
      })
    ];
    const result = aggregateCreatorOverview(contents);
    expect(result.get(30)?.thumbnails[0]).toEqual({
      contentId: 1,
      contentTypeId: 'manga',
      thumbnailUrl: '/api/media/1/thumbnail',
      maturityRatingId: 'r18'
    });
  });

  it('紐づく作品が無いクリエイターは Map に現れない', () => {
    const result = aggregateCreatorOverview([]);
    expect(result.has(99)).toBe(false);
  });
});

describe('aggregatePublisherOverview', () => {
  function publisherContent(
    overrides: Partial<PublisherOverviewContent> = {}
  ): PublisherOverviewContent {
    return {
      id: 1,
      contentTypeId: 'manga',
      thumbnailUrl: '/api/media/1/thumbnail',
      maturityRatingId: null,
      publisherId: null,
      ...overrides
    };
  }

  it('publisherId ごとに contentCount を集計する', () => {
    const contents = [
      publisherContent({ id: 1, publisherId: 5 }),
      publisherContent({ id: 2, publisherId: 5 })
    ];
    const result = aggregatePublisherOverview(contents);
    expect(result.get(5)?.contentCount).toBe(2);
  });

  it('publisherId が null の作品はどのパブリッシャーにも計上しない', () => {
    const result = aggregatePublisherOverview([publisherContent({ publisherId: null })]);
    expect(result.size).toBe(0);
  });
});

describe('aggregateSeriesOverview', () => {
  function seriesContent(overrides: Partial<SeriesOverviewContent> = {}): SeriesOverviewContent {
    return {
      id: 1,
      contentTypeId: 'manga',
      thumbnailUrl: '/api/media/1/thumbnail',
      maturityRatingId: null,
      seriesId: null,
      ...overrides
    };
  }

  it('seriesId ごとに contentCount と代表サムネを集計する', () => {
    const contents = [
      seriesContent({ id: 1, seriesId: 7 }),
      seriesContent({ id: 2, seriesId: 7, thumbnailUrl: '/api/media/2/thumbnail' })
    ];
    const result = aggregateSeriesOverview(contents);
    expect(result.get(7)?.contentCount).toBe(2);
    expect(result.get(7)?.thumbnails.map((t) => t.contentId)).toEqual([1, 2]);
  });

  it('seriesId が null の作品はどのシリーズにも計上しない', () => {
    const result = aggregateSeriesOverview([seriesContent({ seriesId: null })]);
    expect(result.size).toBe(0);
  });
});

describe('aggregateCreatorUsage（購入の作者）', () => {
  it('購入の作者にも使用件数を数える', () => {
    const result = aggregateCreatorUsage([usageContent({ purchaseAuthorId: 5 })]);
    expect(result.get(5)?.totalCount).toBe(1);
  });
});

describe('aggregateCreatorRoleBreakdown', () => {
  it('author ロールの assignment とサブスク・SNS の authorId を author バケットへ合算する', () => {
    const contents = [
      creatorContent({ id: 1, creatorAssignments: [{ creatorId: 10, creatorTypeId: 'author' }] }),
      creatorContent({ id: 2, subscriptionAuthorId: 10 }),
      creatorContent({ id: 3, socialMediaAuthorId: 10 })
    ];
    const result = aggregateCreatorRoleBreakdown(contents, 10);
    expect(result.totalCount).toBe(3);
    expect(result.roleCounts.get('author')).toBe(3);
  });

  it('購入の作者も author バケットへ合算し、同じ作品は1回だけ数える', () => {
    const contents = [
      creatorContent({ id: 1, purchaseAuthorId: 10 }),
      creatorContent({
        id: 2,
        purchaseAuthorId: 10,
        creatorAssignments: [{ creatorId: 10, creatorTypeId: 'author' }]
      })
    ];
    const result = aggregateCreatorRoleBreakdown(contents, 10);
    expect(result.totalCount).toBe(2);
    expect(result.roleCounts.get('author')).toBe(2);
  });

  it('author 以外のロールは assignment 単独でバケットへ計上する（サブスク/SNS は含めない）', () => {
    const contents = [
      creatorContent({ id: 1, creatorAssignments: [{ creatorId: 10, creatorTypeId: 'illust' }] }),
      creatorContent({ id: 2, subscriptionAuthorId: 10 })
    ];
    const result = aggregateCreatorRoleBreakdown(contents, 10);
    expect(result.roleCounts.get('illust')).toBe(1);
    expect(result.roleCounts.get('author')).toBe(1);
    expect(result.totalCount).toBe(2);
  });

  it('同一作品に author と illust 両方で紐づく場合、両方のバケットに計上しつつ totalCount は1件', () => {
    const contents = [
      creatorContent({
        id: 1,
        creatorAssignments: [
          { creatorId: 10, creatorTypeId: 'author' },
          { creatorId: 10, creatorTypeId: 'illust' }
        ]
      })
    ];
    const result = aggregateCreatorRoleBreakdown(contents, 10);
    expect(result.roleCounts.get('author')).toBe(1);
    expect(result.roleCounts.get('illust')).toBe(1);
    expect(result.totalCount).toBe(1);
  });

  it('対象クリエイターに紐づかない作品はカウントしない', () => {
    const contents = [
      creatorContent({ id: 1, creatorAssignments: [{ creatorId: 99, creatorTypeId: 'author' }] })
    ];
    const result = aggregateCreatorRoleBreakdown(contents, 10);
    expect(result.totalCount).toBe(0);
    expect(result.roleCounts.size).toBe(0);
  });
});

describe('aggregateCreatorUsage', () => {
  it('assignment とサブスクの両方に同じ creator がいても1作品1件に畳む', () => {
    const contents = [
      usageContent({
        contentTypeId: 'manga',
        creatorAssignments: [{ creatorId: 10 }],
        subscriptionAuthorId: 10
      })
    ];
    const result = aggregateCreatorUsage(contents);
    expect(result.get(10)?.totalCount).toBe(1);
  });

  it('3経路すべてに同じ creator が出ても1件、SNS 単独経路も取りこぼさない', () => {
    const contents = [
      usageContent({
        contentTypeId: 'manga',
        creatorAssignments: [{ creatorId: 10 }],
        subscriptionAuthorId: 10,
        socialMediaAuthorId: 10
      }),
      usageContent({ contentTypeId: 'video', socialMediaAuthorId: 20 })
    ];
    const result = aggregateCreatorUsage(contents);
    expect(result.get(10)?.totalCount).toBe(1);
    expect(result.get(10)?.countsByContentType.get('manga')).toBe(1);
    expect(result.get(20)?.totalCount).toBe(1);
  });

  // 役割は select していないため、別役割での重複は同じ creatorId の複数 assignment として現れる
  it('同一作品に同じ creator が複数 assignment で出ても形式別件数まで1件に畳む', () => {
    const contents = [
      usageContent({
        contentTypeId: 'manga',
        creatorAssignments: [{ creatorId: 10 }, { creatorId: 10 }]
      })
    ];
    const result = aggregateCreatorUsage(contents);
    expect(result.get(10)?.totalCount).toBe(1);
    expect(result.get(10)?.countsByContentType.get('manga')).toBe(1);
  });

  it('作品形式ごとに件数を振り分ける', () => {
    const contents = [
      usageContent({ contentTypeId: 'manga', creatorAssignments: [{ creatorId: 10 }] }),
      usageContent({ contentTypeId: 'manga', creatorAssignments: [{ creatorId: 10 }] }),
      usageContent({ contentTypeId: 'video', creatorAssignments: [{ creatorId: 10 }] })
    ];
    const result = aggregateCreatorUsage(contents);
    expect(result.get(10)?.totalCount).toBe(3);
    expect(result.get(10)?.countsByContentType.get('manga')).toBe(2);
    expect(result.get(10)?.countsByContentType.get('video')).toBe(1);
  });

  // ランキング側が「キーがある = 実績がある」と読めるよう、0 件の形式はキーごと持たない
  it('本人が使っていない形式のキーは countsByContentType に作らない', () => {
    const contents = [
      usageContent({ contentTypeId: 'manga', creatorAssignments: [{ creatorId: 10 }] }),
      usageContent({ contentTypeId: 'video', creatorAssignments: [{ creatorId: 20 }] })
    ];
    const result = aggregateCreatorUsage(contents);
    expect(result.get(10)?.countsByContentType.has('video')).toBe(false);
    expect([...(result.get(10)?.countsByContentType.keys() ?? [])]).toEqual(['manga']);
  });

  it('空配列を渡すと空 Map を返す', () => {
    expect(aggregateCreatorUsage([]).size).toBe(0);
  });
});

describe('aggregatePublisherUsage', () => {
  it('publisherId ごとに総件数と形式別件数を集計する', () => {
    const contents = [
      usageContent({ contentTypeId: 'manga', publisherId: 5 }),
      usageContent({ contentTypeId: 'manga', publisherId: 5 }),
      usageContent({ contentTypeId: 'video', publisherId: 5 })
    ];
    const result = aggregatePublisherUsage(contents);
    expect(result.get(5)?.totalCount).toBe(3);
    expect(result.get(5)?.countsByContentType.get('manga')).toBe(2);
    expect(result.get(5)?.countsByContentType.get('video')).toBe(1);
  });

  it('publisherId が null の作品はどのパブリッシャーにも計上しない', () => {
    const result = aggregatePublisherUsage([usageContent({ publisherId: null })]);
    expect(result.size).toBe(0);
  });

  it('空配列を渡すと空 Map を返す', () => {
    expect(aggregatePublisherUsage([]).size).toBe(0);
  });
});

// ルート側が content.findMany 1回の結果を両方へ渡せることを型・挙動の両面で保証する
describe('aggregateCreatorUsage / aggregatePublisherUsage の入力共有', () => {
  it('同じ配列を両方へ渡してそれぞれ独立に集計できる', () => {
    const contents = [
      usageContent({
        contentTypeId: 'manga',
        creatorAssignments: [{ creatorId: 10 }],
        publisherId: 5
      }),
      usageContent({ contentTypeId: 'video', subscriptionAuthorId: 10, publisherId: null })
    ];
    const creators = aggregateCreatorUsage(contents);
    const publishers = aggregatePublisherUsage(contents);
    expect(creators.get(10)?.totalCount).toBe(2);
    expect(publishers.get(5)?.totalCount).toBe(1);
    expect(publishers.get(5)?.countsByContentType.has('video')).toBe(false);
  });
});

function seriesUsageContent(overrides: Partial<SeriesUsageContent> = {}): SeriesUsageContent {
  return {
    id: 1,
    contentTypeId: 'manga',
    seriesId: 10,
    volNumber: null,
    thumbnailUrl: null,
    ...overrides
  };
}

describe('aggregateSeriesUsage', () => {
  it('シリーズごとに総件数と作品形式別の件数を数える', () => {
    const result = aggregateSeriesUsage([
      seriesUsageContent({ id: 1, seriesId: 10, contentTypeId: 'manga' }),
      seriesUsageContent({ id: 2, seriesId: 10, contentTypeId: 'manga' }),
      seriesUsageContent({ id: 3, seriesId: 10, contentTypeId: 'novel' }),
      seriesUsageContent({ id: 4, seriesId: 20, contentTypeId: 'manga' })
    ]);

    expect(result.get(10)?.totalCount).toBe(3);
    expect(result.get(10)?.countsByContentType.get('manga')).toBe(2);
    expect(result.get(10)?.countsByContentType.get('novel')).toBe(1);
    expect(result.get(20)?.totalCount).toBe(1);
  });

  it('0 件の作品形式はキーごと持たない（候補行が「0件」を描かないため）', () => {
    const result = aggregateSeriesUsage([
      seriesUsageContent({ seriesId: 10, contentTypeId: 'manga' })
    ]);

    expect(result.get(10)?.countsByContentType.has('novel')).toBe(false);
  });

  it('シリーズに属さない作品は無視する', () => {
    const result = aggregateSeriesUsage([
      seriesUsageContent({ id: 1, seriesId: null }),
      seriesUsageContent({ id: 2, seriesId: 10 })
    ]);

    expect(result.size).toBe(1);
    expect(result.get(10)?.totalCount).toBe(1);
  });

  it('代表サムネは巻数が最小の作品のもの（＝1巻の表紙がシリーズの顔）', () => {
    const result = aggregateSeriesUsage([
      seriesUsageContent({ id: 3, volNumber: 3, thumbnailUrl: '/vol3' }),
      seriesUsageContent({ id: 1, volNumber: 1, thumbnailUrl: '/vol1' }),
      seriesUsageContent({ id: 2, volNumber: 2, thumbnailUrl: '/vol2' })
    ]);

    expect(result.get(10)?.representativeThumbnailUrl).toBe('/vol1');
  });

  it('巻数が無い作品は常に後ろへ回す（巻数付きが1つでもあればそちらが顔になる）', () => {
    const result = aggregateSeriesUsage([
      seriesUsageContent({ id: 1, volNumber: null, thumbnailUrl: '/no-vol' }),
      seriesUsageContent({ id: 2, volNumber: 99, thumbnailUrl: '/vol99' })
    ]);

    expect(result.get(10)?.representativeThumbnailUrl).toBe('/vol99');
  });

  it('巻数が同じなら id が小さい方（＝先に登録した方）を採る', () => {
    const result = aggregateSeriesUsage([
      seriesUsageContent({ id: 9, volNumber: 1, thumbnailUrl: '/later' }),
      seriesUsageContent({ id: 4, volNumber: 1, thumbnailUrl: '/earlier' })
    ]);

    expect(result.get(10)?.representativeThumbnailUrl).toBe('/earlier');
  });

  it('サムネを持たない作品は代表の候補にしない', () => {
    const result = aggregateSeriesUsage([
      seriesUsageContent({ id: 1, volNumber: 1, thumbnailUrl: null }),
      seriesUsageContent({ id: 2, volNumber: 2, thumbnailUrl: '/vol2' })
    ]);

    expect(result.get(10)?.representativeThumbnailUrl).toBe('/vol2');
  });

  it('サムネを持つ作品が1つも無ければ null（呼び出し側は頭文字へフォールバックする）', () => {
    const result = aggregateSeriesUsage([seriesUsageContent({ thumbnailUrl: null })]);

    expect(result.get(10)?.representativeThumbnailUrl).toBeNull();
  });

  it('入力の順序を変えても代表サムネは変わらない（呼び出し側の orderBy に依存しない）', () => {
    const contents = [
      seriesUsageContent({ id: 5, volNumber: 2, thumbnailUrl: '/vol2' }),
      seriesUsageContent({ id: 6, volNumber: null, thumbnailUrl: '/no-vol' }),
      seriesUsageContent({ id: 7, volNumber: 1, thumbnailUrl: '/vol1' }),
      seriesUsageContent({ id: 8, volNumber: 1.5, thumbnailUrl: '/vol1_5' })
    ];
    const forward = aggregateSeriesUsage(contents);
    const reversed = aggregateSeriesUsage([...contents].reverse());

    expect(forward.get(10)?.representativeThumbnailUrl).toBe('/vol1');
    expect(reversed.get(10)?.representativeThumbnailUrl).toBe('/vol1');
  });
});

describe('aggregateTagOverview', () => {
  const tagContent = (id: number, tagIds: number[], thumbnailUrl: string | null = `/t/${id}`) => ({
    id,
    contentTypeId: 'manga',
    thumbnailUrl,
    maturityRatingId: null,
    tagIds
  });

  it('タグごとに作品数と代表サムネを集計し、付与の無いタグは Map に入れない', () => {
    const result = aggregateTagOverview([
      tagContent(3, [1, 2]),
      tagContent(2, [1]),
      tagContent(1, [])
    ]);
    expect(result.get(1)?.contentCount).toBe(2);
    expect(result.get(2)?.contentCount).toBe(1);
    expect(result.has(3)).toBe(false);
    // 入力順（id 降順）のまま代表サムネに並ぶ
    expect(result.get(1)?.thumbnails.map((t) => t.contentId)).toEqual([3, 2]);
  });

  it('代表サムネは最大 10 枚で、作品数は 10 を超えて数える', () => {
    const contents = Array.from({ length: 12 }, (_, i) => tagContent(100 - i, [7]));
    const agg = aggregateTagOverview(contents).get(7);
    expect(agg?.contentCount).toBe(12);
    expect(agg?.thumbnails).toHaveLength(10);
  });

  it('同じ作品に同じタグ id が重複して渡されても 1 回だけ数える', () => {
    expect(aggregateTagOverview([tagContent(1, [5, 5])]).get(5)?.contentCount).toBe(1);
  });

  it('サムネの無い作品も数え、thumbnailUrl は null のまま持つ', () => {
    const agg = aggregateTagOverview([tagContent(1, [5], null)]).get(5);
    expect(agg?.contentCount).toBe(1);
    expect(agg?.thumbnails[0]?.thumbnailUrl).toBeNull();
  });
});
