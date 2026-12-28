import { describe, it, expect } from 'vitest';
import {
  PLATFORM_TYPE_LABELS,
  PLATFORM_TYPE_ORDER,
  platformTypeLabelOf
} from './platformTypeLabels';

describe('PLATFORM_TYPE_ORDER / PLATFORM_TYPE_LABELS', () => {
  it('購入・サブスクリプション・ソーシャルメディアの順で日本語ラベルを持つ', () => {
    expect(PLATFORM_TYPE_ORDER).toEqual(['purchase', 'subscription', 'social_media']);
    expect(PLATFORM_TYPE_LABELS.purchase).toBe('購入');
    expect(PLATFORM_TYPE_LABELS.subscription).toBe('サブスクリプション');
    expect(PLATFORM_TYPE_LABELS.social_media).toBe('ソーシャルメディア');
  });
});

describe('platformTypeLabelOf', () => {
  it('既知の type はラベルを返す', () => {
    expect(platformTypeLabelOf('purchase')).toBe('購入');
  });

  it('未知の id は null を返す', () => {
    expect(platformTypeLabelOf('ghost')).toBeNull();
  });
});
