import { describe, it, expect } from 'vitest';
import { getAuthorLabel, getPriceLabel } from './contentDisplay';
import type { PurchaseContent, SubscriptionContent, SocialMediaContent } from '../types/ui';

const baseFields = {
  id: 1,
  title: 'テスト',
  creatorList: [],
  tags: [],
  price: null,
  currency: undefined,
  platformId: null,
  platformName: 'PC',
  rating: null,
  progressPercent: null,
  isCompleted: false,
  hasOwnProgress: false,
  lastReadPosition: null,
  lastReadFileIndex: null,
  currentFileLength: null,
  fileCount: 0,
  positionPercent: null,
  maturity: 'all',
  type: 'manga',
  thumbnailUrl: undefined,
  releaseDate: null,
  accessedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
};

const basePurchase: PurchaseContent = {
  ...baseFields,
  platformType: 'purchase',
  publisherName: '',
  purchaseDate: null
};

const baseSub: SubscriptionContent = {
  ...baseFields,
  platformType: 'subscription',
  subscriptionAuthorName: ''
};

const baseSocial: SocialMediaContent = {
  ...baseFields,
  platformType: 'social_media',
  socialMediaAuthorName: ''
};

describe('getAuthorLabel', () => {
  it('purchase: publisherName を返す', () => {
    const c: PurchaseContent = { ...basePurchase, publisherName: 'テストサークル' };
    expect(getAuthorLabel(c)).toBe('テストサークル');
  });

  it('purchase: 作者から買った作品は purchaseAuthorName を返す', () => {
    const c: PurchaseContent = {
      ...basePurchase,
      publisherName: '',
      purchaseAuthorName: '個人作者'
    };
    expect(getAuthorLabel(c)).toBe('個人作者');
  });

  it('subscription: subscriptionAuthorName を返す', () => {
    const c: SubscriptionContent = { ...baseSub, subscriptionAuthorName: 'サブスク作者' };
    expect(getAuthorLabel(c)).toBe('サブスク作者');
  });

  it('social_media: socialMediaAuthorName を返す', () => {
    const c: SocialMediaContent = { ...baseSocial, socialMediaAuthorName: 'SM作者' };
    expect(getAuthorLabel(c)).toBe('SM作者');
  });

  it('値が空文字の場合は空文字を返す', () => {
    expect(getAuthorLabel(basePurchase)).toBe('');
  });
});

describe('getPriceLabel', () => {
  it('purchase: 価格をフォーマットして返す', () => {
    const c: PurchaseContent = { ...basePurchase, price: 1200, currency: 'JPY' };
    expect(getPriceLabel(c)).toBe('¥1,200');
  });

  it('subscription + subscriptionTier: tier 文字列を返す', () => {
    const c: SubscriptionContent = { ...baseSub, subscriptionTier: 'スタンダード' };
    expect(getPriceLabel(c)).toBe('スタンダード');
  });

  it('subscription + tier なし: 価格フォーマット', () => {
    const c: SubscriptionContent = { ...baseSub, price: 980, currency: 'JPY' };
    expect(getPriceLabel(c)).toBe('¥980');
  });

  it('price が null の場合は空文字', () => {
    expect(getPriceLabel(basePurchase)).toBe('');
  });
});
