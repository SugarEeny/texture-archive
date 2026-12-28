import { describe, expect, it } from 'vitest';
import {
  addPagePathFor,
  collectedDestinationKind,
  collectedFileUrl,
  collectedStatusOf,
  collectedTitleOf,
  editPagePathFor,
  isCollectedPickableFor,
  platformTypeOf,
  readCollectedParam
} from './collectedRoutes';

describe('addPagePathFor', () => {
  // 追加ページのパスだけ social-media（ハイフン）。router.tsx の宣言に合わせる
  it.each([
    ['purchase', '/contents/add/purchase?collected=12'],
    ['subscription', '/contents/add/subscription?collected=12'],
    ['social_media', '/contents/add/social-media?collected=12']
  ] as const)('%s → %s', (platformType, expected) => {
    expect(addPagePathFor(platformType, 12)).toBe(expected);
  });
});

describe('editPagePathFor', () => {
  it('編集ルートは social_media のまま（router.tsx）', () => {
    expect(editPagePathFor(9, 'social_media', 12)).toBe(
      '/contents/9/edit/social_media?collected=12'
    );
    expect(editPagePathFor(9, 'purchase', 12)).toBe('/contents/9/edit/purchase?collected=12');
  });
});

describe('readCollectedParam', () => {
  it('正の整数なら数値で返す', () => {
    expect(readCollectedParam(new URLSearchParams('collected=12'))).toBe(12);
  });

  it.each([
    ['', '無し'],
    ['collected=abc', '数値でない'],
    ['collected=0', '0'],
    ['collected=-1', '負']
  ])('%s（%s）は null', (query) => {
    expect(readCollectedParam(new URLSearchParams(query))).toBeNull();
  });
});

describe('collectedStatusOf', () => {
  const linked = { id: 9, title: '作品', deletedAt: null };

  it('missing が空でなければ紐付け済みでも壊れている', () => {
    expect(collectedStatusOf({ missing: ['title'], linkedContent: linked })).toBe('broken');
  });

  it('同じ鍵の作品があれば紐付け済み', () => {
    expect(collectedStatusOf({ missing: [], linkedContent: linked })).toBe('linked');
  });

  it('どちらでもなければ未紐付け', () => {
    expect(collectedStatusOf({ missing: [], linkedContent: null })).toBe('unlinked');
  });
});

describe('collectedTitleOf', () => {
  it('title → altTitle → externalId の順で最初にあるもの', () => {
    const base = { externalId: 'RJ01' };
    expect(
      collectedTitleOf({
        ...base,
        payload: { title: 'A', altTitle: 'B', creators: [], tagNames: [] }
      })
    ).toBe('A');
    expect(
      collectedTitleOf({ ...base, payload: { altTitle: 'B', creators: [], tagNames: [] } })
    ).toBe('B');
    expect(collectedTitleOf({ ...base, payload: { creators: [], tagNames: [] } })).toBe('RJ01');
  });
});

describe('collectedFileUrl', () => {
  it('採録 id とファイル位置から作品ファイルの配信 URL を組み立てる', () => {
    expect(collectedFileUrl(12, 0)).toBe('/api/inbox/collected/12/files/0');
    expect(collectedFileUrl(12, 3)).toBe('/api/inbox/collected/12/files/3');
  });

  it('kind を付けると ?kind= で束を指す（付けなければ代表の束）', () => {
    expect(collectedFileUrl(12, 0, 'text')).toBe('/api/inbox/collected/12/files/0?kind=text');
  });
});

describe('platformTypeOf', () => {
  // /master-data の platform id は文字列。採録の platformId は数値なので文字列で突き合わせる
  const platforms = [
    { id: '3', name: 'サイトA', type: 'purchase' as const },
    { id: '4', name: 'サイトB', type: 'social_media' as const }
  ];

  it('id が一致するプラットフォームの種別を返す', () => {
    expect(platformTypeOf(platforms, 4)).toBe('social_media');
  });

  it('無ければ null', () => {
    expect(platformTypeOf(platforms, 99)).toBeNull();
  });
});

describe('collectedDestinationKind / isCollectedPickableFor', () => {
  const PLATFORMS = [
    { id: '1', type: 'purchase' as const },
    { id: '2', type: 'subscription' as const }
  ];

  it('購入の情報がある採録は、サイトの種別によらず購入の追加ページへ行く', () => {
    // サブスク種別のサイトで単品を買った採録（作者から買う）が購入画面へ入る
    expect(collectedDestinationKind({ purchased: true, platformId: 2 }, PLATFORMS)).toBe(
      'purchase'
    );
  });

  it('種別が分からないサイトでも購入の情報があれば購入へ（エラーにしない）', () => {
    expect(collectedDestinationKind({ purchased: true, platformId: 99 }, PLATFORMS)).toBe(
      'purchase'
    );
  });

  it('購入の情報が無ければサイトの種別。不明なら null', () => {
    expect(collectedDestinationKind({ purchased: false, platformId: 2 }, PLATFORMS)).toBe(
      'subscription'
    );
    expect(collectedDestinationKind({ purchased: false, platformId: 99 }, PLATFORMS)).toBeNull();
  });

  it('ピッカーに出すのは行き先がそのページの種類の採録だけ', () => {
    const subscribed = { purchased: true, platformId: 2 };
    expect(isCollectedPickableFor('purchase', subscribed, PLATFORMS)).toBe(true);
    expect(isCollectedPickableFor('subscription', subscribed, PLATFORMS)).toBe(false);
    expect(
      isCollectedPickableFor('subscription', { purchased: false, platformId: 2 }, PLATFORMS)
    ).toBe(true);
  });
});
