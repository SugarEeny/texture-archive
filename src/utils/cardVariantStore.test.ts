import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getCardVariantMemberId,
  setCardVariantMemberId,
  clearCardVariantMemberIds,
  resolveInitialVariantIndex,
  resetCardVariantStoreForTest,
  CARD_VARIANT_STORAGE_KEY
} from './cardVariantStore';
import { createMockPurchaseContent, createMockCardVariantMember } from '../test-utils/mockContent';

/** 本体(id=1) + バリアント2件(id=2,3) の variantGroup を持つ作品 */
function productWithVariants() {
  return createMockPurchaseContent({
    id: 1,
    variantGroup: [
      createMockCardVariantMember({ id: 1, isMain: true }),
      createMockCardVariantMember({ id: 2 }),
      createMockCardVariantMember({ id: 3 })
    ]
  });
}

describe('cardVariantStore - 読み書き', () => {
  beforeEach(() => {
    resetCardVariantStoreForTest();
  });

  it('保存した表示メンバー id を読み出せる', () => {
    setCardVariantMemberId(1, 2);
    expect(getCardVariantMemberId(1)).toBe(2);
  });

  it('未保存の作品は undefined を返す', () => {
    expect(getCardVariantMemberId(999)).toBeUndefined();
  });

  it('null を保存するとエントリが削除される（本体表示に戻す）', () => {
    setCardVariantMemberId(1, 2);
    setCardVariantMemberId(1, null);
    expect(getCardVariantMemberId(1)).toBeUndefined();
  });

  it('clearCardVariantMemberIds で全件消える', () => {
    setCardVariantMemberId(1, 2);
    setCardVariantMemberId(2, 5);
    clearCardVariantMemberIds();
    expect(getCardVariantMemberId(1)).toBeUndefined();
    expect(getCardVariantMemberId(2)).toBeUndefined();
  });
});

describe('cardVariantStore - sessionStorage 永続化', () => {
  beforeEach(() => {
    resetCardVariantStoreForTest();
  });

  it('sessionStorage に保存される', () => {
    setCardVariantMemberId(1, 3);
    expect(JSON.parse(sessionStorage.getItem(CARD_VARIANT_STORAGE_KEY)!)).toEqual({ '1': 3 });
  });

  it('モジュールキャッシュが空でも sessionStorage から復元する（リロード相当）', () => {
    sessionStorage.setItem(CARD_VARIANT_STORAGE_KEY, JSON.stringify({ '1': 3 }));
    expect(getCardVariantMemberId(1)).toBe(3);
  });

  it('clearCardVariantMemberIds は sessionStorage からも消す', () => {
    setCardVariantMemberId(1, 2);
    clearCardVariantMemberIds();
    expect(sessionStorage.getItem(CARD_VARIANT_STORAGE_KEY)).toBeNull();
  });

  it('壊れた JSON が入っていても例外を投げず空として扱う', () => {
    sessionStorage.setItem(CARD_VARIANT_STORAGE_KEY, '{壊れたJSON');
    expect(() => getCardVariantMemberId(1)).not.toThrow();
    expect(getCardVariantMemberId(1)).toBeUndefined();
  });

  it('オブジェクト以外や数値でない値は無視する', () => {
    sessionStorage.setItem(CARD_VARIANT_STORAGE_KEY, '[1,2,3]');
    expect(getCardVariantMemberId(1)).toBeUndefined();

    resetCardVariantStoreForTest();
    sessionStorage.setItem(CARD_VARIANT_STORAGE_KEY, JSON.stringify({ '1': 'x', '2': 7 }));
    expect(getCardVariantMemberId(1)).toBeUndefined();
    expect(getCardVariantMemberId(2)).toBe(7);
  });

  it('sessionStorage が例外を投げる環境でも throw しない', () => {
    const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(() => setCardVariantMemberId(1, 2)).not.toThrow();
    expect(() => getCardVariantMemberId(1)).not.toThrow();
    getSpy.mockRestore();
    setSpy.mockRestore();
  });

  it('保存件数が上限を超えると古いエントリから捨てられる', () => {
    for (let id = 1; id <= 305; id++) {
      setCardVariantMemberId(id, id + 1000);
    }
    // 最初に入れたものは押し出され、直近のものは残る
    expect(getCardVariantMemberId(1)).toBeUndefined();
    expect(getCardVariantMemberId(305)).toBe(1305);
    const saved = JSON.parse(sessionStorage.getItem(CARD_VARIANT_STORAGE_KEY)!);
    expect(Object.keys(saved).length).toBeLessThanOrEqual(300);
  });
});

describe('cardVariantStore - resolveInitialVariantIndex', () => {
  beforeEach(() => {
    resetCardVariantStoreForTest();
  });

  it('未保存なら 0（本体）', () => {
    expect(resolveInitialVariantIndex(productWithVariants())).toBe(0);
  });

  it('保存済みバリアントの variantGroup 内 index を返す', () => {
    setCardVariantMemberId(1, 3);
    expect(resolveInitialVariantIndex(productWithVariants())).toBe(2);
  });

  it('本体 id が保存されていれば 0', () => {
    setCardVariantMemberId(1, 1);
    expect(resolveInitialVariantIndex(productWithVariants())).toBe(0);
  });

  it('保存済みメンバーが variantGroup から消えていれば 0 にフォールバックする', () => {
    setCardVariantMemberId(1, 99);
    expect(resolveInitialVariantIndex(productWithVariants())).toBe(0);
  });

  it('variantGroup が無い（またはバリアント無し）作品は常に 0', () => {
    setCardVariantMemberId(1, 2);
    expect(resolveInitialVariantIndex(createMockPurchaseContent({ id: 1 }))).toBe(0);
    expect(
      resolveInitialVariantIndex(
        createMockPurchaseContent({
          id: 1,
          variantGroup: [createMockCardVariantMember({ id: 1, isMain: true })]
        })
      )
    ).toBe(0);
  });
});
