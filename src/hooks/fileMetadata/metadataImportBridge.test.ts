import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyMetadataPatchToForm,
  ownerKindAfter,
  currentValuesOf,
  primaryEntityFieldOf,
  type MetadataImportFormBridge
} from './metadataImportBridge';
import type { MetadataPatch } from '../../utils/fileMetadata/applyMetadataImport';

/** 3 ページ共通の最小契約だけを持つフォーム（setter は全て spy） */
function baseForm(): MetadataImportFormBridge {
  return {
    title: '',
    setTitle: vi.fn(),
    releaseDate: '',
    setReleaseDate: vi.fn(),
    contentTypeId: 'manga',
    setContentTypeId: vi.fn(),
    creators: [],
    setCreators: vi.fn(),
    tags: [],
    setTags: vi.fn(),
    allTags: [],
    openNewTagDialog: vi.fn()
  };
}

function apply(
  form: MetadataImportFormBridge,
  patch: MetadataPatch,
  target: 'main' | 'variant' = 'main'
) {
  const updateSlot = vi.fn();
  applyMetadataPatchToForm({ form, patch, target, slotId: 'slot-1', updateSlot });
  return updateSlot;
}

describe('primaryEntityFieldOf', () => {
  it('出版社欄があれば代表者はサークルへ', () => {
    const form = { ...baseForm(), publisherName: 'A', setPublisherName: vi.fn() };
    expect(primaryEntityFieldOf(form)).toMatchObject({
      kind: 'publisher',
      label: 'パブリッシャー',
      current: 'A'
    });
  });

  describe('購入ページで作者側を選んでいるとき', () => {
    const authorForm = () => ({
      ...baseForm(),
      purchaseOwnerKind: 'author' as const,
      publisherName: '',
      setPublisherName: vi.fn(),
      purchaseAuthorName: '山田',
      purchaseAuthorId: 21,
      setPurchaseAuthorName: vi.fn(),
      selectPurchaseAuthor: vi.fn()
    });

    it('代表者の欄は作者になり、現在値も作者側の名前', () => {
      expect(primaryEntityFieldOf(authorForm())).toMatchObject({
        kind: 'creator',
        label: '作者',
        current: '山田'
      });
    });

    it('手入力と候補選択は作者側の書き口へ流れる', () => {
      const form = authorForm();
      const field = primaryEntityFieldOf(form);
      field.setName('田中');
      field.select({ id: 3, name: '佐藤' });
      expect(form.setPurchaseAuthorName).toHaveBeenCalledWith('田中');
      expect(form.selectPurchaseAuthor).toHaveBeenCalledWith({ id: 3, name: '佐藤' });
      expect(form.setPublisherName).not.toHaveBeenCalled();
    });

    it('currentValuesOf は作者の名前と種類を通し、primaryCreatorId は通さない', () => {
      expect(currentValuesOf(authorForm())).toMatchObject({
        primaryCreatorName: '山田',
        primaryCreatorId: null,
        primaryOwnerKind: 'author'
      });
    });
  });

  it('無ければ作者へ', () => {
    const form = { ...baseForm(), authorName: 'B', setAuthorName: vi.fn() };
    expect(primaryEntityFieldOf(form)).toMatchObject({
      kind: 'creator',
      label: '作者',
      current: 'B'
    });
  });
});

describe('currentValuesOf', () => {
  it('作者欄のページでは確定済みの作者 id を通し、出版社のページでは通さない', () => {
    const creator = { ...baseForm(), authorName: '山田', setAuthorName: vi.fn(), authorId: 21 };
    expect(currentValuesOf(creator).primaryCreatorId).toBe(21);
    const publisher = { ...baseForm(), setPublisherName: vi.fn(), authorId: 21 };
    expect(currentValuesOf(publisher).primaryCreatorId).toBeNull();
    expect(currentValuesOf({ ...creator, authorId: null }).primaryCreatorId).toBeNull();
  });

  it('採録レーンの反映先（URL / サムネ有無 / 記事有無）も通す', () => {
    const form = {
      ...baseForm(),
      url: 'https://example.test/x',
      hasThumbnail: true,
      hasDescription: false
    };
    expect(currentValuesOf(form)).toMatchObject({
      url: 'https://example.test/x',
      hasThumbnail: true,
      hasDescription: false
    });
  });

  it('持たないページでは undefined のまま（既定チェックは「空欄」扱い）', () => {
    const values = currentValuesOf(baseForm());
    expect(values.url).toBeUndefined();
    expect(values.hasThumbnail).toBeUndefined();
    expect(values.hasDescription).toBeUndefined();
  });

  it('作品形式・レーティングの現在値も通す', () => {
    const form = { ...baseForm(), contentTypeId: 'manga', maturityRatingId: 'r18' };
    expect(currentValuesOf(form)).toMatchObject({
      contentTypeId: 'manga',
      maturityRatingId: 'r18'
    });
  });

  it('レーティング欄を持たないページでは undefined のまま', () => {
    expect(currentValuesOf(baseForm()).maturityRatingId).toBeUndefined();
  });

  it('hasListPrice（編集ページの補完）も通す', () => {
    expect(currentValuesOf({ ...baseForm(), hasListPrice: true }).hasListPrice).toBe(true);
    expect(currentValuesOf(baseForm()).hasListPrice).toBeUndefined();
  });
});

describe('applyMetadataPatchToForm - 採録レーンと鍵', () => {
  const COLLECTED_PATCH: MetadataPatch = {
    platformId: 3,
    externalId: 'RJ01',
    url: 'https://example.test/item/RJ01',
    listPrice: { price: 1320, currency: 'JPY' }
  };

  it('鍵・URL・定価をそれぞれの setter へ流す', () => {
    const form = {
      ...baseForm(),
      setPlatformId: vi.fn(),
      setExternalId: vi.fn(),
      setUrl: vi.fn(),
      setListPrice: vi.fn()
    };
    apply(form, COLLECTED_PATCH);
    expect(form.setPlatformId).toHaveBeenCalledWith(3);
    expect(form.setExternalId).toHaveBeenCalledWith('RJ01');
    expect(form.setUrl).toHaveBeenCalledWith('https://example.test/item/RJ01');
    expect(form.setListPrice).toHaveBeenCalledWith({ price: 1320, currency: 'JPY' });
  });

  it('説明文は setDescription（基本情報の紹介文欄）へ流す。持たないページでは何も起きない', () => {
    const form = { ...baseForm(), setDescription: vi.fn() };
    apply(form, { description: '説明文' });
    expect(form.setDescription).toHaveBeenCalledWith('説明文');
    expect(() => apply(baseForm(), { description: '説明文' })).not.toThrow();
  });

  it('planName は setPlanName（定期購読の追加ページだけ）へ流す', () => {
    const form = { ...baseForm(), setPlanName: vi.fn() };
    apply(form, { planName: 'スタンダード' });
    expect(form.setPlanName).toHaveBeenCalledWith('スタンダード');
  });

  it('planName が無ければ setPlanName を呼ばない / setPlanName が無いページでも落ちない', () => {
    const form = { ...baseForm(), setPlanName: vi.fn() };
    apply(form, { title: 't' });
    expect(form.setPlanName).not.toHaveBeenCalled();
    expect(() => apply(baseForm(), { planName: 'スタンダード' })).not.toThrow();
  });

  it('variant ではプランを流さない', () => {
    const form = { ...baseForm(), setPlanName: vi.fn() };
    apply(form, { planName: 'スタンダード' }, 'variant');
    expect(form.setPlanName).not.toHaveBeenCalled();
  });

  // 編集ページには定価欄が無い等、ページごとに持たない setter がある
  it('setter を持たないページでは呼ばずに済ませる（例外にしない）', () => {
    expect(() => apply(baseForm(), { ...COLLECTED_PATCH, thumbnailUrl: '/t' })).not.toThrow();
  });

  // サムネの File 化は fetch を伴うので純関数のここではやらない（配線フックの仕事）
  it('thumbnailUrl はここでは何もしない', () => {
    const form = { ...baseForm(), setUrl: vi.fn(), setPlatformId: vi.fn() };
    apply(form, { thumbnailUrl: '/api/inbox/collected/12/thumbnail' });
    expect(form.setUrl).not.toHaveBeenCalled();
    expect(form.setPlatformId).not.toHaveBeenCalled();
  });

  it('publisherId があり selectPublisher があれば id ごと確定する', () => {
    const form = { ...baseForm(), setPublisherName: vi.fn(), selectPublisher: vi.fn() };
    apply(form, { publisherName: 'さんぷる社', publisherId: 5 });
    expect(form.selectPublisher).toHaveBeenCalledWith({ id: 5, name: 'さんぷる社' });
    expect(form.setPublisherName).not.toHaveBeenCalled();
  });

  it('selectPublisher が無ければ名前だけ入れる', () => {
    const form = { ...baseForm(), setPublisherName: vi.fn() };
    apply(form, { publisherName: 'さんぷる社', publisherId: 5 });
    expect(form.setPublisherName).toHaveBeenCalledWith('さんぷる社');
  });

  it('publisherId が無ければ従来どおり名前だけ', () => {
    const form = { ...baseForm(), setPublisherName: vi.fn(), selectPublisher: vi.fn() };
    apply(form, { publisherName: 'さんぷる社' });
    expect(form.setPublisherName).toHaveBeenCalledWith('さんぷる社');
    expect(form.selectPublisher).not.toHaveBeenCalled();
  });

  it('maturityRatingId は setMaturityRatingId へ流す', () => {
    const form = { ...baseForm(), setMaturityRatingId: vi.fn() };
    apply(form, { maturityRatingId: 'r18' });
    expect(form.setMaturityRatingId).toHaveBeenCalledWith('r18');
  });

  it('setMaturityRatingId を持たないページでは呼ばずに済ませる', () => {
    expect(() => apply(baseForm(), { maturityRatingId: 'r18' })).not.toThrow();
  });

  it('variant スロットはスロットの更新だけで、鍵をフォームへ流さない', () => {
    const form = { ...baseForm(), setPlatformId: vi.fn() };
    const updateSlot = apply(
      form,
      { ...COLLECTED_PATCH, creators: [{ id: null, name: 'A', roleId: 'author' }] },
      'variant'
    );
    expect(updateSlot).toHaveBeenCalledWith('slot-1', {
      creators: [{ id: null, name: 'A', roleId: 'author' }]
    });
    expect(form.setPlatformId).not.toHaveBeenCalled();
  });
});

describe('日付と日時の書き込み', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('日時のパッチは端末の TZ のフォームの値になる', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    const form = baseForm();
    apply(form, { releaseDate: '2023-10-17', releasedAt: '2023-10-17T14:52:00.000Z' });
    expect(form.setReleaseDate).toHaveBeenCalledWith('2023-10-17 23:52');
  });

  it('日付だけのパッチで日付が同じなら、フォームの時刻は残る', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    const form = { ...baseForm(), releaseDate: '2023-10-17 23:52' };
    apply(form, { releaseDate: '2023-10-17' });
    expect(form.setReleaseDate).toHaveBeenCalledWith('2023-10-17 23:52');
  });

  it('日付だけのパッチで日付が変わるなら、時刻は外れる', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    const form = { ...baseForm(), releaseDate: '2023-10-17 23:52' };
    apply(form, { releaseDate: '2023-10-18' });
    expect(form.setReleaseDate).toHaveBeenCalledWith('2023-10-18');
  });

  it('currentValuesOf は作品の日時（UTC の ISO）を足す。時刻なしは null', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(currentValuesOf({ ...baseForm(), releaseDate: '2023-10-17 23:52' }).releasedAt).toBe(
      '2023-10-17T14:52:00.000Z'
    );
    expect(currentValuesOf({ ...baseForm(), releaseDate: '2023-10-17' }).releasedAt).toBeNull();
  });
});

describe('applyMetadataPatchToForm - 購入の作者', () => {
  const purchaseForm = () => ({
    ...baseForm(),
    publisherName: '',
    setPublisherName: vi.fn(),
    selectPublisher: vi.fn(),
    setPurchaseAuthorName: vi.fn(),
    selectPurchaseAuthor: vi.fn()
  });

  it('id があれば selectPurchaseAuthor で id ごと確定する', () => {
    const form = purchaseForm();
    apply(form, { purchaseAuthor: { id: 21, name: '山田' } });
    expect(form.selectPurchaseAuthor).toHaveBeenCalledWith({ id: 21, name: '山田' });
    expect(form.setPublisherName).not.toHaveBeenCalled();
  });

  it('id が無ければ名前だけ入れる', () => {
    const form = purchaseForm();
    apply(form, { purchaseAuthor: { id: null, name: '山田' } });
    expect(form.setPurchaseAuthorName).toHaveBeenCalledWith('山田');
    expect(form.selectPurchaseAuthor).not.toHaveBeenCalled();
  });

  // 定期購読 / SNS は form.setAuthorName の有無で「作者が必須のページ」を判定している。
  // 購入ページの作者は別名（purchaseAuthor*）なので、クレジットの代表者で埋める分岐は動かない
  it('購入ページではクレジットの代表者で作者を埋める分岐が動かない', () => {
    const form = purchaseForm();
    apply(form, { creators: [{ id: null, name: '花子', roleId: 'author' }] });
    expect(form.setPurchaseAuthorName).not.toHaveBeenCalled();
    expect(form.selectPurchaseAuthor).not.toHaveBeenCalled();
  });
});

// 確定後の持ち主の種類。対応表へ覚える先（作者 = クリエイター / サークル = 出版社）を決める
describe('ownerKindAfter', () => {
  const purchaseForm = (kind?: 'publisher' | 'author') => ({
    ...baseForm(),
    setPublisherName: vi.fn(),
    purchaseOwnerKind: kind
  });

  it('購入ページ以外（定期購読・SNS）は常に creator', () => {
    const form = { ...baseForm(), setAuthorName: vi.fn() };
    expect(ownerKindAfter(form, { publisherName: 'X' })).toBe('creator');
    expect(ownerKindAfter(form, {})).toBe('creator');
  });

  it('購入の作者を取り込むなら、今がサークルでも creator', () => {
    expect(
      ownerKindAfter(purchaseForm('publisher'), { purchaseAuthor: { id: 1, name: 'A' } })
    ).toBe('creator');
  });

  it('サークルを取り込むなら、今が作者でも publisher', () => {
    expect(ownerKindAfter(purchaseForm('author'), { publisherName: 'S' })).toBe('publisher');
  });

  it('持ち主に触れなければ今の種類のまま（省略はサークル）', () => {
    expect(ownerKindAfter(purchaseForm('author'), { title: 'T' })).toBe('creator');
    expect(ownerKindAfter(purchaseForm('publisher'), {})).toBe('publisher');
    expect(ownerKindAfter(purchaseForm(), {})).toBe('publisher');
  });

  it('必須欄で直接確定した値は、取り込み前の種類の欄へ入る', () => {
    expect(ownerKindAfter(purchaseForm('author'), { primaryEntity: { id: 3, name: 'N' } })).toBe(
      'creator'
    );
    expect(ownerKindAfter(purchaseForm('publisher'), { primaryEntity: { id: 3, name: 'N' } })).toBe(
      'publisher'
    );
  });
});
