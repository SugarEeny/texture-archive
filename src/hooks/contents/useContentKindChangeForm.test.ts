import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { createMockContentDetail } from '../../test-utils/mockContentDetail';
import type { KindSitePlatform } from '../../utils/contentKindChange';
import { useContentKindChangeForm } from './useContentKindChangeForm';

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

function setup(detail = subDetail) {
  return renderHook(() => useContentKindChangeForm({ detail, platforms }));
}

describe('useContentKindChangeForm', () => {
  it('開いたときは変える先が未選択で、送れない', () => {
    const { result } = setup();
    expect(result.current.to).toBeNull();
    expect(result.current.canSubmit).toBe(false);
    expect(result.current.attempt()).toBeNull();
  });

  it('作者は引き継いだ値で始まる', () => {
    const { result } = setup();
    expect(result.current.author.name).toBe('月影すみれ');
    expect(result.current.owner.value).toMatchObject({
      kind: 'author',
      author: { name: '月影すみれ', id: 10 }
    });
  });

  it('移る先を切り替えても入力が残る', () => {
    const { result } = setup();
    act(() => result.current.setTo('purchase'));
    act(() => result.current.owner.setPublisherName('新サークル'));
    act(() => result.current.setTo('social_media'));
    act(() => result.current.author.setName('別の作者'));
    act(() => result.current.setTo('purchase'));
    expect(result.current.owner.value.publisher.name).toBe('新サークル');
    expect(result.current.author.name).toBe('別の作者');
  });

  it('送信を試みるまでエラーを出さない', () => {
    const { result } = setup(purchaseCircle);
    act(() => result.current.setTo('subscription'));
    expect(result.current.error).toBeNull();
    let body: unknown = 'x';
    act(() => {
      body = result.current.attempt();
    });
    expect(body).toBeNull();
    expect(result.current.error).toBe('作者を入れてください');
  });

  it('サイトを選び直すまで送れず、選べば本文に platformId が入る', () => {
    const { result } = setup(purchaseCircle);
    act(() => result.current.setTo('subscription'));
    act(() => result.current.author.setName('作者'));
    expect(result.current.site.status).toBe('reselect');
    act(() => {
      expect(result.current.attempt()).toBeNull();
    });
    expect(result.current.error).toBe('サイトを選んでください');
    act(() => result.current.setPlatformId(2));
    let body: unknown;
    act(() => {
      body = result.current.attempt();
    });
    expect(body).toEqual({
      to: 'subscription',
      platformId: 2,
      author: { id: null, name: '作者' },
      planId: null
    });
  });

  it('移る先で使えないサイトの選択は無かったことになる', () => {
    const { result } = setup(purchaseCircle);
    act(() => result.current.setTo('purchase'));
    act(() => result.current.setPlatformId(1));
    act(() => result.current.setTo('subscription'));
    expect(result.current.platformId).toBeUndefined();
  });

  it('プラン欄は作者が確定するまで無効で、作者を替えるとプランが外れる', () => {
    const { result } = setup(purchaseCircle);
    act(() => result.current.setTo('subscription'));
    expect(result.current.planDisabled).toBe(true);
    act(() => result.current.author.select({ id: 10, name: '月影' }));
    expect(result.current.planDisabled).toBe(false);
    act(() => result.current.setPlanId(4));
    expect(result.current.planId).toBe(4);
    act(() => result.current.author.select({ id: 11, name: '別人' }));
    expect(result.current.planId).toBeNull();
    // 元の作者へ戻しても、いったん外れたプランは復活させない
    act(() => result.current.author.select({ id: 10, name: '月影' }));
    expect(result.current.planId).toBeNull();
  });

  it('購入の持ち主を入れて送ると owner が本文に入る', () => {
    const { result } = setup(createMockContentDetail({ platformType: 'social_media' }));
    act(() => result.current.setTo('purchase'));
    act(() => result.current.owner.setPublisherName(' サークル '));
    let body: unknown;
    act(() => {
      body = result.current.attempt();
    });
    expect(body).toEqual({ to: 'purchase', owner: { publisher: { id: null, name: 'サークル' } } });
  });
});
