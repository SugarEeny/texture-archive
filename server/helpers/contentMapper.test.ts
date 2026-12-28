// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { formatContentItem, formatContentDetail } from './contentMapper';

/** 音声以外の files が持つトラックメタデータ（常に null） */
const noTags = { trackTitle: null, trackArtist: null, originalName: null };

const base = {
  id: 1,
  title: 'Test Title',
  path: null,
  label: null,
  releaseDate: null,
  score: 0,
  volNumber: null,
  series: null,
  contentType: { id: 'manga', name: '漫画' },
  contentTypeId: 'manga',
  platform: null,
  platformId: null,
  maturityRating: null,
  maturityRatingId: 'all',
  parentContentId: null,
  deletedAt: null,
  contentPurchase: null,
  contentSubscription: null,
  contentSocialMedia: null,
  contentCreatorAssignments: [],
  contentTagAssignments: [],
  contentFiles: [],
  contentProgress: [],
  priceRecords: [],
  thumbnailPath: null,
  accessedAt: null,
  createdAt: new Date('2024-01-01T00:00:00Z'),
  updatedAt: new Date('2024-01-02T00:00:00Z')
};

describe('formatContentItem', () => {
  describe('hasOwnProgress', () => {
    const variant = (contentProgress: unknown[]) =>
      ({
        id: 2,
        title: 'v',
        label: null,
        contentTypeId: 'manga',
        thumbnailPath: null,
        maturityRatingId: null,
        contentFiles: [],
        contentProgress
      }) as never;
    const prog = { fileIndex: 0, position: 1, isFinished: false };

    it('進捗なしなら false', () => {
      expect(
        formatContentItem({ ...base, childVariants: [variant([])] } as never).hasOwnProgress
      ).toBe(false);
    });
    it('本体に進捗があれば true', () => {
      expect(formatContentItem({ ...base, contentProgress: [prog] } as never).hasOwnProgress).toBe(
        true
      );
    });
    it('バリアントだけに進捗があっても true', () => {
      expect(
        formatContentItem({ ...base, childVariants: [variant([prog])] } as never).hasOwnProgress
      ).toBe(true);
    });
  });

  it('基本フィールドを正しく変換する', () => {
    const result = formatContentItem(base);
    expect(result.id).toBe(1);
    expect(result.title).toBe('Test Title');
    expect(result.type).toBe('manga');
    expect(result.maturity).toBe('all');
  });

  it('releaseDate を ISO 文字列に変換する', () => {
    const item = { ...base, releaseDate: new Date('2023-06-15T00:00:00Z') };
    expect(formatContentItem(item).releaseDate).toBe('2023-06-15T00:00:00.000Z');
  });

  it('releaseDate が null の場合は null を返す', () => {
    expect(formatContentItem(base).releaseDate).toBeNull();
  });

  it('thumbnailPath がある場合は thumbnailUrl を生成する', () => {
    const item = { ...base, thumbnailPath: 'contents/1/thumb.webp' };
    expect(formatContentItem(item).thumbnailUrl).toBe('/api/media/1/thumbnail');
  });

  it('thumbnailPath が null の場合は thumbnailUrl が null', () => {
    expect(formatContentItem(base).thumbnailUrl).toBeNull();
  });

  it('contentPurchase から publisherName、series から seriesName を取得する（price/purchaseDate は PriceRecord へ移行済み）', () => {
    const item = {
      ...base,
      series: { id: 1, title: 'Dragon Ball' },
      contentPurchase: {
        publisherId: 3,
        publisher: { name: 'サンプル出版A' }
      }
    };
    const result = formatContentItem(item);
    expect(result.publisherId).toBe(3);
    expect(result.publisherName).toBe('サンプル出版A');
    expect(result.seriesName).toBe('Dragon Ball');
  });

  it('contentCreatorAssignments を creatorList に変換する', () => {
    const item = {
      ...base,
      contentCreatorAssignments: [
        { creator: { id: 5, name: 'Author A' }, creatorType: { id: 'author', name: '作者' } }
      ]
    };
    expect(formatContentItem(item).creatorList).toEqual([
      { id: 5, name: 'Author A', roleId: 'author', roleName: '作者' }
    ]);
  });

  it('contentTagAssignments を tags に変換する', () => {
    const item = {
      ...base,
      contentTagAssignments: [{ tag: { id: 10, title: 'action' } }]
    };
    expect(formatContentItem(item).tags).toEqual([
      { id: 10, name: 'action', primaryParentTitle: null }
    ]);
  });

  it('createdAt・updatedAt を ISO 文字列に変換する', () => {
    const result = formatContentItem(base);
    expect(result.createdAt).toBe('2024-01-01T00:00:00.000Z');
    expect(result.updatedAt).toBe('2024-01-02T00:00:00.000Z');
  });

  // ゴミ箱一覧が「いつ消したか」を表示し削除日で並べ替えるために必要。通常一覧では常に null
  it('deletedAt を ISO 文字列に変換する', () => {
    const item = { ...base, deletedAt: new Date('2024-05-01T10:00:00Z') };
    expect(formatContentItem(item).deletedAt).toBe('2024-05-01T10:00:00.000Z');
  });

  it('deletedAt が null の場合は null を返す', () => {
    expect(formatContentItem(base).deletedAt).toBeNull();
  });

  it('contentSocialMedia.author.name を socialMediaAuthorName に変換する', () => {
    const item = { ...base, contentSocialMedia: { author: { name: 'WEB作者' } } };
    expect(formatContentItem(item).socialMediaAuthorName).toBe('WEB作者');
  });

  it('contentSocialMedia がない場合は socialMediaAuthorName が空文字', () => {
    expect(formatContentItem(base).socialMediaAuthorName).toBe('');
  });

  it('contentSubscription.author.name を subscriptionAuthorName に変換する', () => {
    const item = { ...base, contentSubscription: { author: { name: 'サブスク作者' } } };
    expect(formatContentItem(item).subscriptionAuthorName).toBe('サブスク作者');
  });

  it('contentSubscription がない場合は subscriptionAuthorName が空文字', () => {
    expect(formatContentItem(base).subscriptionAuthorName).toBe('');
  });

  it('socialMedia コンテンツ: creatorList から主著者 × author ロールを除外する', () => {
    const item = {
      ...base,
      contentSocialMedia: { authorId: 5, author: { id: 5, name: 'WEB作者' } },
      contentCreatorAssignments: [
        { creator: { id: 5, name: 'WEB作者' }, creatorType: { id: 'author', name: '作者' } },
        {
          creator: { id: 6, name: 'イラスト担当' },
          creatorType: { id: 'illust', name: 'イラスト' }
        }
      ]
    };
    const result = formatContentItem(item);
    expect(result.creatorList).toHaveLength(1);
    expect(result.creatorList[0].name).toBe('イラスト担当');
  });

  it('subscription コンテンツ: creatorList から主著者 × author ロールを除外する', () => {
    const item = {
      ...base,
      contentSubscription: { authorId: 7, author: { id: 7, name: 'サブスク作者' } },
      contentCreatorAssignments: [
        { creator: { id: 7, name: 'サブスク作者' }, creatorType: { id: 'author', name: '作者' } }
      ]
    };
    const result = formatContentItem(item);
    expect(result.creatorList).toHaveLength(0);
  });

  it('priceRecords に paid がある場合 price・currency を返す', () => {
    const item = {
      ...base,
      priceRecords: [
        {
          priceType: 'paid',
          price: '1980.00',
          currency: 'JPY',
          acquiredAt: new Date('2024-06-01T00:00:00Z')
        }
      ]
    };
    const result = formatContentItem(item);
    expect(result.price).toBeCloseTo(1980);
    expect(result.currency).toBe('JPY');
    expect(result.purchaseDate).toBe('2024-06-01T00:00:00.000Z');
  });

  it('priceRecords がない場合 price は null、currency は undefined', () => {
    const result = formatContentItem(base);
    expect(result.price).toBeNull();
    expect(result.currency).toBeUndefined();
  });

  // 購入額はオーナーの個人情報。フロントで隠すだけでは API を直接叩かれると漏れる。
  // 型の波及を抑えるためキー自体は返し、値だけ落とす
  it('canSeePurchase=false のとき金額系の値だけ落とす（キーは残す）', () => {
    const item = {
      ...base,
      priceRecords: [
        {
          priceType: 'paid',
          price: '1980.00',
          currency: 'JPY',
          acquiredAt: new Date('2024-06-01T00:00:00Z')
        }
      ]
    };
    const result = formatContentItem(item, false);

    expect(result.price).toBeNull();
    expect(result.currency).toBeUndefined();
    expect(result.purchaseDate).toBeNull();
    // キーは存在する（ContentBase.price は必須プロパティなので消すと型が波及する）
    expect('price' in result).toBe(true);
    expect('purchaseDate' in result).toBe(true);
    // 金額以外は従来どおり返る
    expect(result.title).toBe(base.title);
  });

  it('canSeePurchase 省略時は従来どおり返す（既定は表示）', () => {
    const item = {
      ...base,
      priceRecords: [
        {
          priceType: 'paid',
          price: '1980.00',
          currency: 'JPY',
          acquiredAt: new Date('2024-06-01T00:00:00Z')
        }
      ]
    };
    expect(formatContentItem(item).price).toBeCloseTo(1980);
  });

  it('contentSubscription.plan.name を subscriptionTier として返す', () => {
    const item = {
      ...base,
      contentSubscription: {
        authorId: null,
        author: null,
        plan: { name: 'スタンダード' }
      }
    };
    expect(formatContentItem(item).subscriptionTier).toBe('スタンダード');
  });

  it('contentSubscription.plan がない場合 subscriptionTier は null', () => {
    const item = { ...base, contentSubscription: { authorId: null, author: null, plan: null } };
    expect(formatContentItem(item).subscriptionTier).toBeNull();
  });

  it('contentProgress.fileIndex=0 の position を lastReadPosition として返す', () => {
    const item = {
      ...base,
      contentProgress: [{ fileIndex: 0, position: 7, isFinished: false }]
    };
    expect(formatContentItem(item).lastReadPosition).toBe(7);
  });

  it('contentProgress が無い場合 lastReadPosition は null', () => {
    expect(formatContentItem(base).lastReadPosition).toBeNull();
  });

  it('複数 progress がある場合 max(fileIndex) の position を lastReadPosition として返す', () => {
    const item = {
      ...base,
      contentProgress: [
        { fileIndex: 0, position: 100, isFinished: true },
        { fileIndex: 2, position: 30, isFinished: false }
      ]
    };
    expect(formatContentItem(item).lastReadPosition).toBe(30);
  });

  it('lastReadFileIndex は max(fileIndex) を返す', () => {
    const item = {
      ...base,
      contentProgress: [
        { fileIndex: 0, position: 100, isFinished: true },
        { fileIndex: 2, position: 30, isFinished: false }
      ]
    };
    expect(formatContentItem(item).lastReadFileIndex).toBe(2);
  });

  it('contentProgress が無い場合 lastReadFileIndex は null', () => {
    expect(formatContentItem(base).lastReadFileIndex).toBeNull();
  });

  it('currentFileLength は lastReadFileIndex に対応する contentFile の length を返す', () => {
    const item = {
      ...base,
      contentFiles: [
        { fileIndex: 0, length: 200, fileName: 'a.cbz', fileSize: null },
        { fileIndex: 1, length: 150, fileName: 'b.cbz', fileSize: null }
      ],
      contentProgress: [{ fileIndex: 1, position: 50, isFinished: false }]
    };
    expect(formatContentItem(item).currentFileLength).toBe(150);
  });

  it('currentFileLength は progress がなければ null', () => {
    expect(formatContentItem(base).currentFileLength).toBeNull();
  });

  it('単一ファイル・進捗なしでも currentFileLength は contentFiles[0].length を返す（カード用動画長補完）', () => {
    const item = {
      ...base,
      contentTypeId: 'video',
      contentFiles: [{ fileIndex: 0, length: 60000, fileName: 'video.mp4', fileSize: null }],
      contentProgress: []
    };
    expect(formatContentItem(item).currentFileLength).toBe(60000);
  });

  it('複数ファイル・進捗なしなら currentFileLength は null（単一ファイルのみ補完）', () => {
    const item = {
      ...base,
      contentTypeId: 'video',
      contentFiles: [
        { fileIndex: 0, length: 60000, fileName: 'a.mp4', fileSize: null },
        { fileIndex: 1, length: 90000, fileName: 'b.mp4', fileSize: null }
      ],
      contentProgress: []
    };
    expect(formatContentItem(item).currentFileLength).toBeNull();
  });

  it('複数ファイル動画は files に fileIndex/fileName/length/position/isFinished の配列を返す', () => {
    const item = {
      ...base,
      contentTypeId: 'video',
      contentFiles: [
        { fileIndex: 0, length: 60000, fileName: 'a.mp4', fileSize: null },
        { fileIndex: 1, length: 90000, fileName: 'b.mp4', fileSize: null }
      ],
      contentProgress: []
    };
    // 進捗なし: position=null, isFinished=false
    expect(formatContentItem(item).files).toEqual([
      {
        fileIndex: 0,
        fileName: 'a.mp4',
        length: 60000,
        position: null,
        isFinished: false,
        ...noTags
      },
      {
        fileIndex: 1,
        fileName: 'b.mp4',
        length: 90000,
        position: null,
        isFinished: false,
        ...noTags
      }
    ]);
  });

  it('複数ファイル動画: files に per-file の position と isFinished が含まれる', () => {
    const item = {
      ...base,
      contentTypeId: 'video',
      contentFiles: [
        { fileIndex: 0, length: 60000, fileName: 'a.mp4', fileSize: null },
        { fileIndex: 1, length: 90000, fileName: 'b.mp4', fileSize: null }
      ],
      contentProgress: [
        { fileIndex: 0, position: 30000, isFinished: false },
        { fileIndex: 1, position: 90000, isFinished: true }
      ]
    };
    expect(formatContentItem(item).files).toEqual([
      {
        fileIndex: 0,
        fileName: 'a.mp4',
        length: 60000,
        position: 30000,
        isFinished: false,
        ...noTags
      },
      {
        fileIndex: 1,
        fileName: 'b.mp4',
        length: 90000,
        position: 90000,
        isFinished: true,
        ...noTags
      }
    ]);
  });

  it('単一ファイル動画は files を返さない（空 or undefined）', () => {
    const item = {
      ...base,
      contentTypeId: 'video',
      contentFiles: [{ fileIndex: 0, length: 60000, fileName: 'v.mp4', fileSize: null }],
      contentProgress: []
    };
    const result = formatContentItem(item);
    expect(!result.files || result.files.length === 0).toBe(true);
  });

  it('画像コンテンツは files を返さない（空 or undefined）', () => {
    const item = {
      ...base,
      contentTypeId: 'image',
      contentFiles: [
        { fileIndex: 0, length: null, fileName: 'a.jpg', fileSize: null },
        { fileIndex: 1, length: null, fileName: 'b.jpg', fileSize: null }
      ],
      contentProgress: []
    };
    const result = formatContentItem(item);
    expect(!result.files || result.files.length === 0).toBe(true);
  });

  it('fileCount は contentFiles の件数を返す', () => {
    const item = {
      ...base,
      contentFiles: [
        { fileIndex: 0, length: 100, fileName: 'a.cbz', fileSize: null },
        { fileIndex: 1, length: 100, fileName: 'b.cbz', fileSize: null }
      ]
    };
    expect(formatContentItem(item).fileCount).toBe(2);
  });

  it('positionPercent は実際の position で計算した % を返す', () => {
    const item = {
      ...base,
      contentTypeId: 'manga',
      contentFiles: [{ fileIndex: 0, length: 120, fileName: 'a.cbz', fileSize: null }],
      contentProgress: [{ fileIndex: 0, position: 60, isFinished: false }]
    };
    expect(formatContentItem(item).positionPercent).toBe(50); // 60/120*100
  });

  it('positionPercent: isFinished=true でも実 position で計算する', () => {
    const item = {
      ...base,
      contentTypeId: 'manga',
      contentFiles: [{ fileIndex: 0, length: 120, fileName: 'a.cbz', fileSize: null }],
      contentProgress: [{ fileIndex: 0, position: 50, isFinished: true }]
    };
    // progressPercent なら 100 だが、positionPercent は 50/120=41
    expect(formatContentItem(item).positionPercent).toBe(41);
    expect(formatContentItem(item).progressPercent).toBe(100);
  });

  it('image type: positionPercent は fileIndex=0 の position/fileCount*100 で返す', () => {
    const item = {
      ...base,
      contentTypeId: 'image',
      contentFiles: Array.from({ length: 20 }, (_, i) => ({
        fileIndex: i,
        length: null,
        fileName: `${i}.jpg`,
        fileSize: null
      })),
      contentProgress: [{ fileIndex: 0, position: 4, isFinished: false }]
    };
    expect(formatContentItem(item).positionPercent).toBe(20); // 4/20*100
    expect(formatContentItem(item).progressPercent).toBe(20); // 4/20*100
  });

  it('image type: isFinished=true なら progressPercent=100', () => {
    const item = {
      ...base,
      contentTypeId: 'image',
      contentFiles: Array.from({ length: 20 }, (_, i) => ({
        fileIndex: i,
        length: null,
        fileName: `${i}.jpg`,
        fileSize: null
      })),
      contentProgress: [{ fileIndex: 0, position: 4, isFinished: true }]
    };
    expect(formatContentItem(item).progressPercent).toBe(100);
  });

  it('childVariants がない場合 variantGroup は空配列（切替UI非表示）', () => {
    expect(formatContentItem(base).variantGroup).toEqual([]);
  });

  it('childVariants がある場合 本体+子バリアントで variantGroup を組む（各メンバーは進捗フィールドを含む）', () => {
    const item = {
      ...base,
      childVariants: [
        {
          id: 2,
          title: 'Variant B',
          label: '特典',
          contentTypeId: 'video',
          thumbnailPath: 'variant/2/thumbnail.webp',
          maturityRatingId: null,
          contentFiles: [],
          contentProgress: []
        }
      ]
    };
    expect(formatContentItem(item).variantGroup).toEqual([
      {
        id: 1,
        title: 'Test Title',
        label: null,
        contentTypeId: 'manga',
        thumbnailUrl: null,
        isMain: true,
        maturityRatingId: 'all',
        progressPercent: null,
        positionPercent: null,
        isCompleted: false,
        lastReadPosition: null,
        lastReadFileIndex: null,
        currentFileLength: null,
        fileCount: 0,
        files: []
      },
      {
        id: 2,
        title: 'Variant B',
        label: '特典',
        contentTypeId: 'video',
        thumbnailUrl: '/api/media/2/thumbnail',
        isMain: false,
        maturityRatingId: null,
        progressPercent: null,
        positionPercent: null,
        isCompleted: false,
        lastReadPosition: null,
        lastReadFileIndex: null,
        currentFileLength: null,
        fileCount: 0,
        files: []
      }
    ]);
  });

  it('バリアントの contentFiles/contentProgress から進捗を計算する', () => {
    const item = {
      ...base,
      childVariants: [
        {
          id: 2,
          title: 'Variant B',
          label: null,
          contentTypeId: 'manga',
          thumbnailPath: null,
          maturityRatingId: null,
          contentFiles: [{ fileIndex: 0, fileName: 'a.cbz', length: 120 }],
          contentProgress: [{ fileIndex: 0, position: 60, isFinished: false }]
        }
      ]
    };
    const variant = formatContentItem(item).variantGroup[1];
    expect(variant.progressPercent).toBe(50);
    expect(variant.positionPercent).toBe(50);
    expect(variant.lastReadPosition).toBe(60);
  });

  it('複数ファイル動画バリアントは files に per-file 進捗を含む', () => {
    const item = {
      ...base,
      childVariants: [
        {
          id: 2,
          title: 'Variant B',
          label: null,
          contentTypeId: 'video',
          thumbnailPath: null,
          maturityRatingId: null,
          contentFiles: [
            { fileIndex: 0, fileName: 'a.mp4', length: 60000 },
            { fileIndex: 1, fileName: 'b.mp4', length: 90000 }
          ],
          contentProgress: [{ fileIndex: 0, position: 30000, isFinished: false }]
        }
      ]
    };
    const variant = formatContentItem(item).variantGroup[1];
    expect(variant.files).toEqual([
      {
        fileIndex: 0,
        fileName: 'a.mp4',
        length: 60000,
        position: 30000,
        isFinished: false,
        ...noTags
      },
      {
        fileIndex: 1,
        fileName: 'b.mp4',
        length: 90000,
        position: null,
        isFinished: false,
        ...noTags
      }
    ]);
  });
});

// ============================================
// formatContentDetail
// ============================================

function buildDetailRow(overrides: Record<string, unknown> = {}) {
  const now = new Date('2025-01-01T00:00:00.000Z');
  return {
    id: 1,
    title: 'テスト作品',
    score: 80,
    volNumber: null,
    releaseDate: new Date('2024-06-15T00:00:00.000Z'),
    releasedAt: null,
    path: '/data/contents/purchase/1_pub/1_test/',
    label: null,
    externalId: null,
    url: null,
    readingDirection: null,
    thumbnailPath: 'purchase/1_pub/1_test/thumbnail.webp',
    accessedAt: new Date('2025-01-10T00:00:00.000Z'),
    createdAt: now,
    updatedAt: now,
    contentTypeId: 'video',
    contentType: { id: 'video', name: '動画' },
    maturityRatingId: 'all',
    maturityRating: { id: 'all', name: '全年齢' },
    platformId: 1,
    platform: { id: 1, name: 'サンプルストアA', type: 'purchase' },
    parentContentId: null,
    parentContent: null,
    series: { id: 1, title: 'テストシリーズ' },
    contentPurchase: {
      publisherId: 1,
      publisher: { id: 1, name: 'テスト出版社' }
    },
    contentSubscription: null,
    contentSocialMedia: null,
    contentCreatorAssignments: [
      {
        creator: { id: 1, name: '山田太郎' },
        creatorType: { id: 'illust', name: 'イラスト' }
      }
    ],
    contentTagAssignments: [
      {
        tag: {
          id: 1,
          title: 'SF',
          primaryParent: null,
          category: { id: 1, name: 'ジャンル' }
        }
      }
    ],
    contentFiles: [
      { fileIndex: 0, fileName: 'chapter01.mkv', length: 120000 },
      { fileIndex: 1, fileName: 'chapter02.mkv', length: 180000 }
    ],
    contentProgress: [{ fileIndex: 0, position: 120000, isFinished: true }],
    contentBookmarks: [
      {
        id: 1,
        fileIndex: 0,
        positionStart: 5000,
        positionEnd: 10000,
        kind: 'position',
        comment: '重要なシーン',
        filePath: null,
        fileName: null,
        createdAt: new Date('2025-01-05T00:00:00.000Z')
      }
    ],
    priceRecords: [
      {
        id: 'pr-1',
        priceType: 'paid',
        price: 2480,
        currency: 'JPY',
        baseAmount: 2480,
        baseCurrency: 'JPY',
        note: null,
        acquiredAt: new Date('2025-01-01T00:00:00.000Z'),
        acquiredTimeKnown: true,
        expiresAt: null,
        subscriptionPlan: null
      }
    ],
    childVariants: [
      {
        id: 2,
        title: 'テスト作品',
        label: '特典',
        score: null,
        contentTypeId: 'video',
        contentType: { id: 'video', name: '動画' },
        maturityRatingId: 'all',
        contentCreatorAssignments: [],
        contentTagAssignments: [],
        contentFiles: []
      }
    ],
    ...overrides
  };
}

describe('formatContentDetail', () => {
  it('基本フィールドを正しく変換する', () => {
    const result = formatContentDetail(buildDetailRow());

    expect(result.id).toBe(1);
    expect(result.title).toBe('テスト作品');
    expect(result.score).toBe(80);
    expect(result.releaseDate).toBe('2024-06-15T00:00:00.000Z');
    expect(result.path).toBe('/data/contents/purchase/1_pub/1_test/');
    expect(result.label).toBeNull();
    expect(result.thumbnailUrl).toBe('/api/media/1/thumbnail');
    expect(result.accessedAt).toBe('2025-01-10T00:00:00.000Z');
    expect(result.createdAt).toBe('2025-01-01T00:00:00.000Z');
    expect(result.updatedAt).toBe('2025-01-01T00:00:00.000Z');
  });

  it('externalId / url をそのまま返す', () => {
    const result = formatContentDetail(
      buildDetailRow({ externalId: 'AB123456', url: 'https://example.com/work/AB123456' })
    );

    expect(result.externalId).toBe('AB123456');
    expect(result.url).toBe('https://example.com/work/AB123456');
  });

  it('externalId / url が未設定なら null を返す', () => {
    const result = formatContentDetail(buildDetailRow());

    expect(result.externalId).toBeNull();
    expect(result.url).toBeNull();
  });

  it('readingDirection は rtl / ltr をそのまま返し、未設定と語彙外は null に落とす', () => {
    expect(formatContentDetail(buildDetailRow({ readingDirection: 'rtl' })).readingDirection).toBe(
      'rtl'
    );
    expect(formatContentDetail(buildDetailRow({ readingDirection: 'ltr' })).readingDirection).toBe(
      'ltr'
    );
    expect(formatContentDetail(buildDetailRow()).readingDirection).toBeNull();
    // DB は String? なので、手で入った想定外の値がフロントの判別ユニオンを壊さないよう落とす
    expect(
      formatContentDetail(buildDetailRow({ readingDirection: 'ttb' })).readingDirection
    ).toBeNull();
  });

  it('分類情報を正しく変換する', () => {
    const result = formatContentDetail(buildDetailRow());

    expect(result.contentTypeId).toBe('video');
    expect(result.contentTypeName).toBe('動画');
    expect(result.maturityRatingId).toBe('all');
    expect(result.maturityRatingLabel).toBe('全年齢');
    expect(result.platformName).toBe('サンプルストアA');
    expect(result.platformType).toBe('purchase');
  });

  it('買い切り情報を正しく変換する', () => {
    const result = formatContentDetail(buildDetailRow());

    expect(result.publisherName).toBe('テスト出版社');
    expect(result.publisherId).toBe(1);
    expect(result.seriesTitle).toBe('テストシリーズ');
  });

  it('contentPurchase が無い場合 publisherId は null', () => {
    const result = formatContentDetail(
      buildDetailRow({ contentPurchase: null, contentSubscription: null, contentSocialMedia: null })
    );

    expect(result.publisherId).toBeNull();
  });

  it('サブスクリプション情報を正しく変換する', () => {
    const result = formatContentDetail(
      buildDetailRow({
        contentPurchase: null,
        series: null,
        contentSubscription: {
          author: { id: 1, name: 'サブスク作者' },
          plan: { id: 1, name: 'プレミアム', tier: 2 }
        }
      })
    );

    expect(result.authorName).toBe('サブスク作者');
    expect(result.subscriptionPlanName).toBe('プレミアム');
    expect(result.publisherName).toBe('');
    expect(result.seriesTitle).toBe('');
  });

  it('サブスクリプションの作者 id を authorId で返す', () => {
    const result = formatContentDetail(
      buildDetailRow({
        contentPurchase: null,
        contentSubscription: {
          authorId: 10,
          author: { id: 10, name: 'サブスク作者' },
          plan: null
        },
        contentSocialMedia: null
      })
    );

    expect(result.authorId).toBe(10);
  });

  it('クリエイター一覧を正しく変換する', () => {
    const result = formatContentDetail(buildDetailRow());

    expect(result.creatorList).toHaveLength(1);
    expect(result.creatorList[0]).toEqual({
      id: 1,
      name: '山田太郎',
      roleId: 'illust',
      roleName: 'イラスト'
    });
  });

  it('タグにカテゴリを含める', () => {
    const result = formatContentDetail(buildDetailRow());

    expect(result.tags).toHaveLength(1);
    expect(result.tags[0]).toEqual({
      id: 1,
      name: 'SF',
      primaryParentTitle: null,
      category: 'ジャンル',
      iconPath: null
    });
  });

  it('タグの画像（iconPath）を詳細に含める', () => {
    const result = formatContentDetail(
      buildDetailRow({
        contentTagAssignments: [
          {
            tag: {
              id: 3,
              title: '画像あり',
              primaryParent: null,
              category: null,
              iconPath: 'tags/3/icon-0123456789ab.png'
            }
          }
        ]
      })
    );

    expect(result.tags[0].iconPath).toBe('tags/3/icon-0123456789ab.png');
  });

  it('タグのカテゴリがnullの場合はnullを返す', () => {
    const result = formatContentDetail(
      buildDetailRow({
        contentTagAssignments: [
          { tag: { id: 2, title: '未分類', primaryParent: null, category: null } }
        ]
      })
    );

    expect(result.tags[0].category).toBeNull();
  });

  it('ファイル一覧を正しく変換する', () => {
    const result = formatContentDetail(buildDetailRow());

    expect(result.files).toHaveLength(2);
    expect(result.files[0]).toEqual({
      fileIndex: 0,
      fileName: 'chapter01.mkv',
      length: 120000,
      fileSize: null,
      trackTitle: null,
      trackArtist: null,
      albumName: null,
      trackNo: null,
      originalName: null
    });
  });

  it('ファイルに originalName があれば files へ通す（無ければ null）', () => {
    const result = formatContentDetail(
      buildDetailRow({
        contentFiles: [
          {
            fileIndex: 0,
            fileName: '0001.mp3',
            length: 1000,
            fileSize: null,
            originalName: '元.mp3'
          },
          { fileIndex: 1, fileName: '0002.mp3', length: 1000, fileSize: null }
        ]
      })
    );
    expect(result.files.map((f) => f.originalName)).toEqual(['元.mp3', null]);
  });

  it('ファイルに fileSize が含まれている場合に Number 変換して返す', () => {
    const result = formatContentDetail(
      buildDetailRow({
        contentFiles: [
          { fileIndex: 0, fileName: 'video.mkv', length: 120000, fileSize: BigInt(1048576) }
        ]
      })
    );
    expect(result.files[0].fileSize).toBe(1048576);
  });

  it('音声のトラックメタデータを files に含める', () => {
    const result = formatContentDetail(
      buildDetailRow({
        contentFiles: [
          {
            fileIndex: 0,
            fileName: '01.mp3',
            length: 180000,
            fileSize: null,
            trackTitle: '星の航路',
            trackArtist: '佐藤ひとし',
            albumName: 'ナイトフライト',
            trackNo: 1
          }
        ]
      })
    );

    expect(result.files[0]).toMatchObject({
      trackTitle: '星の航路',
      trackArtist: '佐藤ひとし',
      albumName: 'ナイトフライト',
      trackNo: 1
    });
  });

  it('トラックメタデータの無いファイルでは各項目が null になる', () => {
    const result = formatContentDetail(buildDetailRow());

    expect(result.files[0]).toMatchObject({
      trackTitle: null,
      trackArtist: null,
      albumName: null,
      trackNo: null
    });
  });

  it('子バリアントに files が含まれる', () => {
    const result = formatContentDetail(
      buildDetailRow({
        childVariants: [
          {
            id: 2,
            title: 'テスト作品',
            label: '特典',
            score: null,
            contentTypeId: 'video',
            contentType: { id: 'video', name: '動画' },
            maturityRatingId: 'all',
            contentCreatorAssignments: [],
            contentTagAssignments: [],
            contentFiles: [
              { fileIndex: 0, fileName: 'dlc.zip', length: null, fileSize: BigInt(512) }
            ]
          }
        ]
      })
    );
    expect(result.childVariants[0].files).toHaveLength(1);
    expect(result.childVariants[0].files[0]).toEqual({
      fileIndex: 0,
      fileName: 'dlc.zip',
      length: null,
      fileSize: 512,
      trackTitle: null,
      trackArtist: null,
      albumName: null,
      trackNo: null,
      originalName: null
    });
  });

  it('進捗情報を正しく変換する', () => {
    const result = formatContentDetail(buildDetailRow());

    expect(result.progress).toHaveLength(1);
    expect(result.progress[0]).toEqual({ fileIndex: 0, position: 120000, isFinished: true });
  });

  it('ブックマークを正しく変換する（createdAt を ISO文字列に）', () => {
    const result = formatContentDetail(buildDetailRow());

    expect(result.bookmarks).toHaveLength(1);
    expect(result.bookmarks[0]).toEqual({
      id: 1,
      fileIndex: 0,
      positionStart: 5000,
      positionEnd: 10000,
      kind: 'position',
      comment: '重要なシーン',
      filePath: null,
      fileName: null,
      createdAt: '2025-01-05T00:00:00.000Z'
    });
  });

  it('価格記録を正しく変換する', () => {
    const result = formatContentDetail(buildDetailRow());

    expect(result.priceRecords).toHaveLength(1);
    expect(result.priceRecords[0]).toEqual({
      id: 'pr-1',
      priceType: 'paid',
      price: 2480,
      currency: 'JPY',
      baseAmount: 2480,
      baseCurrency: 'JPY',
      note: null,
      acquiredAt: '2025-01-01T00:00:00.000Z',
      // 時刻の有無の印もそのまま渡す（表示で日付だけにするかを決める）
      acquiredTimeKnown: true,
      expiresAt: null,
      subscriptionPlanName: null,
      collected: null
    });
  });

  it('価格記録にサブスクプラン名を含める', () => {
    const result = formatContentDetail(
      buildDetailRow({
        priceRecords: [
          {
            id: 'pr-2',
            priceType: 'paid',
            price: 500,
            currency: 'JPY',
            baseAmount: 500,
            baseCurrency: 'JPY',
            note: null,
            acquiredAt: new Date('2025-02-01T00:00:00.000Z'),
            acquiredTimeKnown: true,
            expiresAt: null,
            subscriptionPlan: { id: 1, name: 'スタンダード', tier: 1 }
          }
        ]
      })
    );

    expect(result.priceRecords[0].subscriptionPlanName).toBe('スタンダード');
  });

  it('採録から取り込まれた記録は collected（id・title）を返す', () => {
    const result = formatContentDetail(
      buildDetailRow({
        priceRecords: [
          {
            id: 'pr-3',
            priceType: 'paid',
            price: 800,
            currency: 'JPY',
            baseAmount: 800,
            baseCurrency: 'JPY',
            note: null,
            acquiredAt: new Date('2025-03-01T00:00:00.000Z'),
            acquiredTimeKnown: true,
            expiresAt: null,
            subscriptionPlan: null,
            collectedMetadata: { id: 9, title: 'サンプル採録', externalId: 'EX-9' }
          }
        ]
      })
    );

    expect(result.priceRecords[0].collected).toEqual({ id: 9, title: 'サンプル採録' });
  });

  // title が取れなかった採録（壊れた投函）でも識別できるよう externalId へ落とす
  it('採録の title が null のとき externalId を代わりに使う', () => {
    const result = formatContentDetail(
      buildDetailRow({
        priceRecords: [
          {
            id: 'pr-4',
            priceType: 'paid',
            price: 800,
            currency: 'JPY',
            baseAmount: 800,
            baseCurrency: 'JPY',
            note: null,
            acquiredAt: new Date('2025-03-01T00:00:00.000Z'),
            acquiredTimeKnown: true,
            expiresAt: null,
            subscriptionPlan: null,
            collectedMetadata: { id: 9, title: null, externalId: 'EX-9' }
          }
        ]
      })
    );

    expect(result.priceRecords[0].collected).toEqual({ id: 9, title: 'EX-9' });
  });

  it('手入力の記録（collectedMetadata なし）は collected が null', () => {
    expect(formatContentDetail(buildDetailRow()).priceRecords[0].collected).toBeNull();
  });

  // 購入額はオーナーの個人情報。canSeePurchase=false のときは collected を含め丸ごと隠す
  it('canSeePurchase=false のとき priceRecords ごと空にする（collected も非表示）', () => {
    const result = formatContentDetail(
      buildDetailRow({
        priceRecords: [
          {
            id: 'pr-5',
            priceType: 'paid',
            price: 800,
            currency: 'JPY',
            baseAmount: 800,
            baseCurrency: 'JPY',
            note: null,
            acquiredAt: new Date('2025-03-01T00:00:00.000Z'),
            acquiredTimeKnown: true,
            expiresAt: null,
            subscriptionPlan: null,
            collectedMetadata: { id: 9, title: 'サンプル採録', externalId: 'EX-9' }
          }
        ]
      }),
      false
    );

    expect(result.priceRecords).toEqual([]);
  });

  it('子バリアントを正しく変換する', () => {
    const result = formatContentDetail(buildDetailRow());

    expect(result.childVariants).toHaveLength(1);
    expect(result.childVariants[0]).toEqual({
      id: 2,
      title: 'テスト作品',
      label: '特典',
      score: null,
      contentType: '動画',
      contentTypeId: 'video',
      maturityRatingId: 'all',
      thumbnailUrl: null,
      creators: [],
      tags: [],
      files: []
    });
  });

  it('子バリアントに creators と tags が含まれる', () => {
    const result = formatContentDetail(
      buildDetailRow({
        childVariants: [
          {
            id: 3,
            title: 'バリアント',
            label: 'DLC',
            score: 4,
            contentTypeId: 'manga',
            contentType: { id: 'manga', name: '漫画' },
            maturityRatingId: 'r18',
            contentCreatorAssignments: [
              {
                creator: { id: 5, name: '作者A' },
                creatorTypeId: 'author',
                creatorType: { id: 'author', name: '作者' }
              }
            ],
            contentTagAssignments: [
              { tag: { id: 10, title: 'アクション', primaryParent: { title: 'ジャンル' } } }
            ],
            contentFiles: []
          }
        ]
      })
    );

    expect(result.childVariants[0].contentTypeId).toBe('manga');
    expect(result.childVariants[0].maturityRatingId).toBe('r18');
    expect(result.childVariants[0].creators).toEqual([{ id: 5, name: '作者A', roleId: 'author' }]);
    expect(result.childVariants[0].tags).toEqual([
      { id: 10, name: 'アクション', primaryParentTitle: 'ジャンル' }
    ]);
  });

  it('parentContent がある場合に id・title・本体の platformType を返す', () => {
    const result = formatContentDetail(
      buildDetailRow({
        parentContentId: 10,
        parentContent: {
          id: 10,
          title: '親作品',
          contentPurchase: { contentId: 10 },
          contentSubscription: null,
          contentSocialMedia: null
        }
      })
    );

    expect(result.parentContent).toEqual({ id: 10, title: '親作品', platformType: 'purchase' });
  });

  it('parentContent が null の場合に null を返す', () => {
    const result = formatContentDetail(buildDetailRow());

    expect(result.parentContent).toBeNull();
  });

  it('進捗率と完了フラグを計算する', () => {
    const result = formatContentDetail(buildDetailRow());

    // file0: 120000ms finished, file1: 180000ms no progress → 120000/300000 = 40%
    expect(result.progressPercent).toBe(40);
    expect(result.isCompleted).toBe(false);
  });

  it('thumbnailPath が null の場合 thumbnailUrl は null', () => {
    const result = formatContentDetail(buildDetailRow({ thumbnailPath: null }));

    expect(result.thumbnailUrl).toBeNull();
  });

  it('releaseDate が null の場合 null を返す', () => {
    const result = formatContentDetail(buildDetailRow({ releaseDate: null }));

    expect(result.releaseDate).toBeNull();
  });

  it('contentSocialMedia に author があれば socialMediaAuthorName に変換する', () => {
    const result = formatContentDetail(
      buildDetailRow({
        series: null,
        contentPurchase: null,
        contentSubscription: null,
        contentSocialMedia: { author: { id: 3, name: 'WEB作者' } }
      })
    );

    expect(result.socialMediaAuthorName).toBe('WEB作者');
    expect(result.seriesTitle).toBe('');
  });

  it('ソーシャルメディアの作者 id を socialMediaAuthorId で返す', () => {
    const result = formatContentDetail(
      buildDetailRow({
        series: null,
        contentPurchase: null,
        contentSubscription: null,
        contentSocialMedia: { authorId: 30, author: { id: 30, name: 'WEB作者' } }
      })
    );

    expect(result.socialMediaAuthorId).toBe(30);
  });

  it('series があれば seriesTitle に変換する（ソーシャルメディアコンテンツ）', () => {
    const result = formatContentDetail(
      buildDetailRow({
        series: { id: 1, title: 'WEBシリーズ' },
        contentPurchase: null,
        contentSubscription: null,
        contentSocialMedia: { author: null }
      })
    );

    expect(result.socialMediaAuthorName).toBeNull();
    expect(result.seriesTitle).toBe('WEBシリーズ');
  });

  it('contentSocialMedia が null の場合 socialMediaAuthorName は null', () => {
    const result = formatContentDetail(buildDetailRow({ series: null, contentSocialMedia: null }));

    expect(result.socialMediaAuthorName).toBeNull();
    expect(result.seriesTitle).toBe('');
  });

  it('subscription コンテンツ: creatorList から主著者 × author ロールを除外する', () => {
    const result = formatContentDetail(
      buildDetailRow({
        contentPurchase: null,
        contentSubscription: {
          authorId: 10,
          author: { id: 10, name: 'サブスク作者' },
          plan: null
        },
        contentCreatorAssignments: [
          {
            creator: { id: 10, name: 'サブスク作者' },
            creatorType: { id: 'author', name: '作者' }
          },
          {
            creator: { id: 20, name: 'イラスト担当' },
            creatorType: { id: 'illust', name: 'イラスト' }
          }
        ]
      })
    );

    expect(result.creatorList).toHaveLength(1);
    expect(result.creatorList[0].name).toBe('イラスト担当');
  });

  it('socialMedia コンテンツ: creatorList から主著者 × author ロールを除外する', () => {
    const result = formatContentDetail(
      buildDetailRow({
        contentPurchase: null,
        contentSubscription: null,
        contentSocialMedia: {
          authorId: 30,
          author: { id: 30, name: 'WEB作者' },
          series: null
        },
        contentCreatorAssignments: [
          { creator: { id: 30, name: 'WEB作者' }, creatorType: { id: 'author', name: '作者' } },
          { creator: { id: 40, name: 'ナレーター' }, creatorType: { id: 'CV', name: 'CV' } }
        ]
      })
    );

    expect(result.creatorList).toHaveLength(1);
    expect(result.creatorList[0].name).toBe('ナレーター');
  });

  it('purchase コンテンツ: creatorList は全件表示（除外しない）', () => {
    const result = formatContentDetail(
      buildDetailRow({
        contentCreatorAssignments: [
          { creator: { id: 1, name: '山田太郎' }, creatorType: { id: 'illust', name: 'イラスト' } },
          { creator: { id: 2, name: '鈴木一郎' }, creatorType: { id: 'author', name: '作者' } }
        ]
      })
    );

    expect(result.creatorList).toHaveLength(2);
  });

  it('子バリアントに thumbnailUrl が含まれる', () => {
    const result = formatContentDetail(
      buildDetailRow({
        childVariants: [
          {
            id: 2,
            title: 'テスト作品',
            label: '特典',
            score: null,
            contentTypeId: 'video',
            contentType: { name: '動画' },
            maturityRatingId: 'all',
            thumbnailPath: 'contents/2/thumbnail.webp',
            contentCreatorAssignments: [],
            contentTagAssignments: [],
            contentFiles: []
          }
        ]
      })
    );
    expect(result.childVariants[0].thumbnailUrl).toBe('/api/media/2/thumbnail');
  });

  it('子バリアントの thumbnailPath が null なら thumbnailUrl は null', () => {
    const result = formatContentDetail(
      buildDetailRow({
        childVariants: [
          {
            id: 2,
            title: 'テスト作品',
            label: '特典',
            score: null,
            contentTypeId: 'video',
            contentType: { name: '動画' },
            maturityRatingId: 'all',
            thumbnailPath: null,
            contentCreatorAssignments: [],
            contentTagAssignments: [],
            contentFiles: []
          }
        ]
      })
    );
    expect(result.childVariants[0].thumbnailUrl).toBeNull();
  });
});

describe('主たる親タグの伏せ（成人向け）', () => {
  const child = (parentAdult?: boolean) => ({
    tag: {
      id: 2,
      title: '子',
      primaryParent: {
        title: '成人向けの親',
        ...(parentAdult === undefined ? {} : { adult: parentAdult })
      }
    }
  });
  const parentTitleOf = (tags: { primaryParentTitle: string | null }[]) =>
    tags[0].primaryParentTitle;

  it('formatContentItem: 既定（見えない側）では adult の親の名前を null にする', () => {
    const row = { ...base, contentTagAssignments: [child(true)] } as never;
    expect(parentTitleOf(formatContentItem(row).tags)).toBeNull();
    expect(parentTitleOf(formatContentItem(row, true, false).tags)).toBeNull();
  });

  it('formatContentItem: 見える人（canSeeAdult = true）には親の名前を返す', () => {
    const row = { ...base, contentTagAssignments: [child(true)] } as never;
    expect(parentTitleOf(formatContentItem(row, true, true).tags)).toBe('成人向けの親');
  });

  it('adult が false / 未設定の親は、既定でも名前を返す', () => {
    for (const adult of [false, undefined]) {
      const row = { ...base, contentTagAssignments: [child(adult)] } as never;
      expect(parentTitleOf(formatContentItem(row).tags)).toBe('成人向けの親');
    }
  });

  it('formatContentDetail: 本体とバリアントの両方で伏せる', () => {
    const variant = {
      id: 9,
      title: 'v',
      label: null,
      score: null,
      contentTypeId: 'manga',
      contentType: null,
      maturityRatingId: null,
      contentCreatorAssignments: [],
      contentTagAssignments: [child(true)],
      contentFiles: []
    };
    const row = buildDetailRow({
      contentTagAssignments: [child(true)],
      childVariants: [variant]
    });
    const hidden = formatContentDetail(row);
    expect(parentTitleOf(hidden.tags)).toBeNull();
    expect(parentTitleOf(hidden.childVariants[0].tags)).toBeNull();
    const shown = formatContentDetail(row, true, true);
    expect(parentTitleOf(shown.tags)).toBe('成人向けの親');
    expect(parentTitleOf(shown.childVariants[0].tags)).toBe('成人向けの親');
  });
});
