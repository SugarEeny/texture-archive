import { describe, it, expect } from 'vitest';
import { getAuthorSubtitle } from './viewerSubtitle';
import { createMockContentDetail } from '../../test-utils/mockContentDetail';

describe('getAuthorSubtitle', () => {
  it('購入ではサークルを出す', () => {
    const c = createMockContentDetail({ platformType: 'purchase', publisherName: '星空工房' });
    expect(getAuthorSubtitle(c)).toBe('星空工房');
  });

  it('作者から買った作品は購入の作者を出す', () => {
    const c = createMockContentDetail({
      platformType: 'purchase',
      publisherName: '',
      purchaseAuthorName: '東雲いつき'
    });
    expect(getAuthorSubtitle(c)).toBe('東雲いつき');
  });

  it('サークルがあれば購入の作者より優先する', () => {
    const c = createMockContentDetail({
      platformType: 'purchase',
      publisherName: '星空工房',
      purchaseAuthorName: '東雲いつき'
    });
    expect(getAuthorSubtitle(c)).toBe('星空工房');
  });

  it('購入の作者はサブスクの作者より先に見る', () => {
    const c = createMockContentDetail({
      platformType: 'subscription',
      publisherName: '',
      purchaseAuthorName: '購入者',
      authorName: 'サブスク作者'
    });
    expect(getAuthorSubtitle(c)).toBe('購入者');
  });

  it('サブスクは作者名、SNS は投稿者名', () => {
    const sub = createMockContentDetail({
      platformType: 'subscription',
      publisherName: '',
      authorName: 'A'
    });
    const sns = createMockContentDetail({
      platformType: 'social_media',
      publisherName: '',
      socialMediaAuthorName: 'S'
    });
    expect(getAuthorSubtitle(sub)).toBe('A');
    expect(getAuthorSubtitle(sns)).toBe('S');
  });

  it('どれも無ければ undefined', () => {
    const c = createMockContentDetail({ platformType: 'purchase', publisherName: '' });
    expect(getAuthorSubtitle(c)).toBeUndefined();
  });
});
