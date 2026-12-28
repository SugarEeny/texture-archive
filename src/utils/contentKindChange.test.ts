import { describe, expect, it } from 'vitest';
import { createMockContentDetail, createMockPriceRecord } from '../test-utils/mockContentDetail';
import {
  buildKindChangeBody,
  detachedItems,
  kindChangeError,
  kindOwnerInitial,
  ownerCarryNote,
  publisherDetachNote,
  siteNoSitesNote,
  siteState,
  summarizeCurrentKind,
  type KindChangeFormValue,
  type KindSitePlatform
} from './contentKindChange';

const platforms: KindSitePlatform[] = [
  { id: 1, name: 'ストアA', type: 'purchase' },
  { id: 2, name: 'サブスクA', type: 'subscription' },
  { id: 3, name: 'SNS A', type: 'social_media' }
];

const subDetail = createMockContentDetail({
  platformType: 'subscription',
  platformName: 'サブスクA',
  authorName: '月影すみれ',
  authorId: 10,
  subscriptionPlanName: '500円プラン'
});
const purchaseCircle = createMockContentDetail({
  platformType: 'purchase',
  platformName: 'ストアA',
  publisherName: 'クリムゾンサークル',
  publisherId: 5
});

const emptyOwner = {
  kind: 'publisher' as const,
  publisher: { name: '', id: null },
  author: { name: '', id: null }
};

function form(over: Partial<KindChangeFormValue> = {}): KindChangeFormValue {
  return {
    to: 'purchase',
    owner: emptyOwner,
    author: { name: '', id: null },
    platformId: undefined,
    planId: null,
    ...over
  };
}

describe('summarizeCurrentKind', () => {
  it('サブスクはサイトと作者を並べる', () => {
    expect(summarizeCurrentKind(subDetail)).toEqual({
      kind: 'subscription',
      label: 'サブスク',
      text: 'サブスクA · 作者 月影すみれ'
    });
  });
  it('購入のサークルと作者を区別する', () => {
    expect(summarizeCurrentKind(purchaseCircle).text).toBe(
      'ストアA · パブリッシャー クリムゾンサークル'
    );
    const author = createMockContentDetail({
      platformType: 'purchase',
      platformName: 'ストアA',
      purchaseAuthorName: '作者X'
    });
    expect(summarizeCurrentKind(author).text).toBe('ストアA · 作者 作者X');
  });
  it('サイトも持ち主も無ければ空の部分を省く', () => {
    const d = createMockContentDetail({
      platformType: 'social_media',
      socialMediaAuthorName: null
    });
    expect(summarizeCurrentKind(d).text).toBe('');
  });
  it('どれでもなければ kind は null', () => {
    expect(summarizeCurrentKind(createMockContentDetail()).kind).toBeNull();
  });
});

describe('detachedItems', () => {
  it('サブスクから出るとプランと期限 / プラン付きの価格記録が外れる', () => {
    const d = createMockContentDetail({
      ...subDetail,
      priceRecords: [
        createMockPriceRecord({ id: 'a', expiresAt: '2026-01-01T00:00:00.000Z' }),
        createMockPriceRecord({ id: 'b', subscriptionPlanName: '500円プラン' }),
        createMockPriceRecord({ id: 'c' })
      ]
    });
    expect(detachedItems(d, 'purchase')).toEqual({ planName: '500円プラン', priceRecordCount: 2 });
  });
  it('サブスクへ移るときは何も外れない', () => {
    const d = createMockContentDetail({
      ...purchaseCircle,
      priceRecords: [createMockPriceRecord({ expiresAt: '2026-01-01T00:00:00.000Z' })]
    });
    expect(detachedItems(d, 'subscription')).toEqual({ planName: null, priceRecordCount: 0 });
  });
  it('プラン名が空なら planName は null', () => {
    const d = createMockContentDetail({ platformType: 'social_media' });
    expect(detachedItems(d, 'purchase').planName).toBeNull();
  });
});

describe('siteState', () => {
  it('今のサイトが移る先で使えるなら keep', () => {
    expect(siteState(subDetail, 'purchase', platforms).status).toBe('keep');
  });
  it('使えなければ reselect', () => {
    const s = siteState(purchaseCircle, 'subscription', platforms);
    expect(s).toMatchObject({ status: 'reselect', currentName: 'ストアA' });
  });
  it('サイトが未設定なら unset（任意）', () => {
    const d = createMockContentDetail({ platformType: 'purchase', platformName: '' });
    expect(siteState(d, 'subscription', platforms).status).toBe('unset');
  });
  it('使えず、移る先の種別のサイトがマスタに無ければ noSites', () => {
    const only = platforms.filter((p) => p.type === 'purchase');
    expect(siteState(purchaseCircle, 'subscription', only).status).toBe('noSites');
  });
  it('マスタに無い名前は使えないものとして扱う', () => {
    const d = createMockContentDetail({ platformType: 'purchase', platformName: '消えたサイト' });
    expect(siteState(d, 'purchase', platforms).status).toBe('reselect');
  });
});

describe('siteNoSitesNote', () => {
  it('種別のサイトが無いときだけ注記を返す', () => {
    const only = platforms.filter((p) => p.type === 'purchase');
    expect(siteNoSitesNote('subscription', only)).toBe('サブスクのサイトがありません');
    expect(siteNoSitesNote('social_media', only)).toBe('SNSのサイトがありません');
    expect(siteNoSitesNote('subscription', platforms)).toBeNull();
    expect(siteNoSitesNote('purchase', [])).toBeNull();
  });
});

describe('kindOwnerInitial', () => {
  it('サブスク → 購入は作者側へ引き継ぐ', () => {
    expect(kindOwnerInitial(subDetail, 'purchase')).toEqual({
      kind: 'author',
      name: '月影すみれ',
      id: 10
    });
  });
  it('作者がいなければ空のサークル側', () => {
    const d = createMockContentDetail({ platformType: 'social_media' });
    expect(kindOwnerInitial(d, 'purchase')).toEqual({ kind: 'publisher', name: '', id: null });
  });
  it('購入（作者）→ サブスクは作者を引き継ぎ、サークルは引き継がない', () => {
    const d = createMockContentDetail({
      platformType: 'purchase',
      purchaseAuthorName: '作者X',
      purchaseAuthorId: 7
    });
    expect(kindOwnerInitial(d, 'subscription')).toEqual({ kind: 'author', name: '作者X', id: 7 });
    expect(kindOwnerInitial(purchaseCircle, 'subscription')).toEqual({
      kind: 'author',
      name: '',
      id: null
    });
  });
  it('サブスク ↔ SNS は作者をそのまま引き継ぐ', () => {
    const sns = createMockContentDetail({
      platformType: 'social_media',
      socialMediaAuthorName: 'SNS作者',
      socialMediaAuthorId: 3
    });
    expect(kindOwnerInitial(sns, 'subscription')).toEqual({
      kind: 'author',
      name: 'SNS作者',
      id: 3
    });
    expect(kindOwnerInitial(subDetail, 'social_media').name).toBe('月影すみれ');
  });
});

describe('注記', () => {
  it('引き継いだ作者の注記（購入へ）', () => {
    expect(ownerCarryNote(subDetail, 'purchase')).toBe(
      'サブスクの作者を引き継ぎました。変えることもできます。'
    );
  });
  it('引き継ぐ作者がいなければ null', () => {
    expect(ownerCarryNote(purchaseCircle, 'subscription')).toBeNull();
  });
  it('サークルが外れる注記は購入から出るときだけ', () => {
    expect(publisherDetachNote(purchaseCircle, 'subscription')).toBe(
      'パブリッシャー「クリムゾンサークル」は持ち主から外れます。'
    );
    expect(publisherDetachNote(subDetail, 'purchase')).toBeNull();
  });
});

describe('kindChangeError', () => {
  it('変える先が未選択なら文言を返す', () => {
    expect(kindChangeError(form({ to: null }), 'keep')).toBe('変える先を選んでください');
  });
  it('購入は持ち主が空ならエラー、入っていれば通る', () => {
    expect(kindChangeError(form(), 'keep')).toBe('パブリッシャーか作者のどちらかを入れてください');
    const owner = { ...emptyOwner, publisher: { name: 'X', id: null } };
    expect(kindChangeError(form({ owner }), 'keep')).toBeNull();
  });
  it('サブスク / SNS は作者が必須', () => {
    expect(kindChangeError(form({ to: 'subscription' }), 'keep')).toBe('作者を入れてください');
    const f = form({ to: 'social_media', author: { name: ' 作者 ', id: null } });
    expect(kindChangeError(f, 'keep')).toBeNull();
  });
  it('選び直しが要るのに未選択ならエラー', () => {
    const f = form({ to: 'subscription', author: { name: 'a', id: null } });
    expect(kindChangeError(f, 'reselect')).toBe('サイトを選んでください');
    expect(kindChangeError({ ...f, platformId: 2 }, 'reselect')).toBeNull();
    expect(kindChangeError(f, 'noSites')).toBe('サイトを選んでください');
  });
  it('未設定にできるのは購入、または元が未設定のときだけ', () => {
    const f = form({ to: 'subscription', author: { name: 'a', id: null }, platformId: null });
    expect(kindChangeError(f, 'keep')).toBe('サイトを選んでください');
    expect(kindChangeError(f, 'unset')).toBeNull();
    const owner = { ...emptyOwner, kind: 'author' as const, author: { name: 'a', id: 1 } };
    expect(kindChangeError(form({ owner, platformId: null }), 'keep')).toBeNull();
  });
});

describe('buildKindChangeBody', () => {
  it('to が未選択なら null', () => {
    expect(buildKindChangeBody(form({ to: null }))).toBeNull();
  });
  it('購入は持ち主の選んでいる側だけを送る。platformId 未指定は省く', () => {
    const owner = {
      kind: 'author' as const,
      publisher: { name: '残り', id: 1 },
      author: { name: ' 作者 ', id: 9 }
    };
    expect(buildKindChangeBody(form({ owner }))).toEqual({
      to: 'purchase',
      owner: { author: { id: 9, name: '作者' } }
    });
  });
  it('サブスクは作者とプランを送り、platformId を指定すれば含める', () => {
    const f = form({
      to: 'subscription',
      author: { name: ' 月影 ', id: 10 },
      planId: 4,
      platformId: 2
    });
    expect(buildKindChangeBody(f)).toEqual({
      to: 'subscription',
      platformId: 2,
      author: { id: 10, name: '月影' },
      planId: 4
    });
  });
  it('SNS はプランを送らない。null の platformId は含める', () => {
    const f = form({
      to: 'social_media',
      author: { name: 'a', id: null },
      planId: 4,
      platformId: null
    });
    expect(buildKindChangeBody(f)).toEqual({
      to: 'social_media',
      platformId: null,
      author: { id: null, name: 'a' }
    });
  });
});
