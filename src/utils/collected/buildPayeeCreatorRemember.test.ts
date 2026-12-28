import { describe, expect, it } from 'vitest';
import {
  buildPayeeCreatorRemember,
  type PayeeCreatorRememberInput
} from './buildPayeeCreatorRemember';

const BASE: PayeeCreatorRememberInput = {
  platformId: 3,
  externalId: 'site-1',
  rememberAliases: true,
  entityKind: 'creator',
  patch: { primaryEntity: { id: 21, name: '山田' } },
  currentAuthorId: null,
  resolvedPrimary: null
};

describe('buildPayeeCreatorRemember', () => {
  it('ID があり、適用後の作者がマスタに確定していれば要求を返す', () => {
    expect(buildPayeeCreatorRemember(BASE)).toEqual({
      platformId: 3,
      payeeExternalId: 'site-1',
      creatorId: 21
    });
  });

  it('作者を取り込まないときは、フォームの今の作者（確定済みの id）を使う', () => {
    expect(buildPayeeCreatorRemember({ ...BASE, patch: {}, currentAuthorId: 8 })).toMatchObject({
      creatorId: 8
    });
  });

  it('チェック OFF・ID 無し・作者未確定・同じ対応のときは null', () => {
    expect(buildPayeeCreatorRemember({ ...BASE, rememberAliases: false })).toBeNull();
    expect(buildPayeeCreatorRemember({ ...BASE, externalId: undefined })).toBeNull();
    // 新規作成で id がまだ無い
    expect(
      buildPayeeCreatorRemember({ ...BASE, patch: { primaryEntity: { id: null, name: '新人' } } })
    ).toBeNull();
    // 名前だけ入れた（id 不明）。フォームの今の作者は使わない
    expect(
      buildPayeeCreatorRemember({
        ...BASE,
        patch: { primaryCreatorName: '新人' },
        currentAuthorId: 8
      })
    ).toBeNull();
    expect(buildPayeeCreatorRemember({ ...BASE, patch: {}, currentAuthorId: null })).toBeNull();
    // すでに同じ ID の対応で解決していた
    expect(
      buildPayeeCreatorRemember({
        ...BASE,
        resolvedPrimary: { creatorId: 21, matchedBy: 'externalId' }
      })
    ).toBeNull();
  });

  it('名前で引いただけの解決や、別のクリエイターの対応は覚える（最新の選択で上書き）', () => {
    expect(
      buildPayeeCreatorRemember({ ...BASE, resolvedPrimary: { creatorId: 21 } })
    ).not.toBeNull();
    expect(
      buildPayeeCreatorRemember({
        ...BASE,
        resolvedPrimary: { creatorId: 99, matchedBy: 'externalId' }
      })
    ).not.toBeNull();
  });

  it('購入の作者を取り込むなら、その id（クリエイターとして確定済み）を覚える', () => {
    expect(
      buildPayeeCreatorRemember({
        ...BASE,
        patch: { purchaseAuthor: { id: 21, name: '山田' } },
        currentAuthorId: 8
      })
    ).toMatchObject({ creatorId: 21 });
    // 引けていない（id が無い）作者は覚えない。フォームの今の作者へも戻らない
    expect(
      buildPayeeCreatorRemember({
        ...BASE,
        patch: { purchaseAuthor: { id: null, name: '新人' } },
        currentAuthorId: 8
      })
    ).toBeNull();
  });

  it('代表者がクリエイターではない（購入のサークル）ときは覚えない', () => {
    expect(buildPayeeCreatorRemember({ ...BASE, entityKind: 'publisher' })).toBeNull();
  });
});
