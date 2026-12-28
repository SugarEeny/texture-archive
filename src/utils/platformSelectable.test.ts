import { describe, it, expect } from 'vitest';
import { isPlatformSelectableFor } from './platformSelectable';

type Kind = 'purchase' | 'subscription' | 'social_media';
const kinds: Kind[] = ['purchase', 'subscription', 'social_media'];

describe('isPlatformSelectableFor', () => {
  it.each(kinds)('購入の作品は %s 種別のプラットフォームも選べる', (platformType) => {
    expect(isPlatformSelectableFor('purchase', platformType)).toBe(true);
  });

  it.each([
    ['subscription', 'subscription', true],
    ['subscription', 'purchase', false],
    ['subscription', 'social_media', false],
    ['social_media', 'social_media', true],
    ['social_media', 'purchase', false],
    ['social_media', 'subscription', false]
  ] as const)('%s の作品 × %s 種別 = %s', (kind, platformType, expected) => {
    expect(isPlatformSelectableFor(kind, platformType)).toBe(expected);
  });
});
