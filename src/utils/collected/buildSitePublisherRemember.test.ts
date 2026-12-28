import { describe, expect, it } from 'vitest';
import {
  buildSitePublisherRemember,
  type SitePublisherRememberInput
} from './buildSitePublisherRemember';

const BASE: SitePublisherRememberInput = {
  platformId: 3,
  externalId: 'circle-1',
  rememberAliases: true,
  entityKind: 'publisher',
  patch: { publisherName: 'サークルA', publisherId: 11 },
  currentPublisherId: null,
  resolvedPublisher: null
};

describe('buildSitePublisherRemember', () => {
  it('ID があり、適用後のサークルがマスタに確定していれば要求を返す', () => {
    expect(buildSitePublisherRemember(BASE)).toEqual({
      platformId: 3,
      publisherExternalId: 'circle-1',
      publisherId: 11
    });
  });

  it('必須欄で直接確定したサークル（primaryEntity）が publisher の行より勝つ', () => {
    // bridge は publisherName → primaryEntity の順に当てるので、最後に当たる方が残る
    expect(
      buildSitePublisherRemember({
        ...BASE,
        patch: { publisherName: 'サークルA', publisherId: 11, primaryEntity: { id: 12, name: 'B' } }
      })
    ).toMatchObject({ publisherId: 12 });
  });

  it('サークルを取り込まないときは、フォームの今のサークル（確定済みの id）を使う', () => {
    expect(buildSitePublisherRemember({ ...BASE, patch: {}, currentPublisherId: 8 })).toMatchObject(
      { publisherId: 8 }
    );
  });

  it('チェック OFF・ID 無し・作者欄のページのときは null', () => {
    expect(buildSitePublisherRemember({ ...BASE, rememberAliases: false })).toBeNull();
    expect(buildSitePublisherRemember({ ...BASE, externalId: undefined })).toBeNull();
    // 定期購読・SNS は代表者がクリエイター。サークルの欄が無い
    expect(buildSitePublisherRemember({ ...BASE, entityKind: 'creator' })).toBeNull();
  });

  it('適用後のサークルの id が分からないときは null', () => {
    // 名前だけ（新規作成予定）
    expect(
      buildSitePublisherRemember({ ...BASE, patch: { publisherName: '新サークル' } })
    ).toBeNull();
    expect(
      buildSitePublisherRemember({ ...BASE, patch: { primaryEntity: { id: null, name: '新' } } })
    ).toBeNull();
    // primaryCreator の行は名前だけを欄へ入れる（id を捨てる）ので、出所が曖昧なら覚えない
    expect(
      buildSitePublisherRemember({
        ...BASE,
        patch: { publisherName: 'サークルA', publisherId: 11, primaryCreatorName: '山田' }
      })
    ).toBeNull();
    expect(buildSitePublisherRemember({ ...BASE, patch: {}, currentPublisherId: null })).toBeNull();
  });

  it('すでに同じ ID の対応で同じサークルに決まっていたなら null（覚え直さない）', () => {
    expect(
      buildSitePublisherRemember({
        ...BASE,
        resolvedPublisher: { id: 11, matchedBy: 'externalId' }
      })
    ).toBeNull();
    // 対応と違うサークルを人が選んだら覚え直す
    expect(
      buildSitePublisherRemember({
        ...BASE,
        resolvedPublisher: { id: 99, matchedBy: 'externalId' }
      })
    ).toMatchObject({ publisherId: 11 });
  });

  it('確定後の持ち主が作者（購入の作者を取り込む）なら、サークルの対応は覚えない', () => {
    expect(
      buildSitePublisherRemember({
        ...BASE,
        entityKind: 'creator',
        patch: { publisherName: 'サークルA', publisherId: 11 },
        currentPublisherId: 8
      })
    ).toBeNull();
  });
});
