// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { mapPlatformToResponse, filterPlatformsByType } from './platformUtils';

const MOCK_PLATFORMS = [
  { id: 1, name: 'サンプルストアA', type: 'purchase' },
  { id: 2, name: 'サンプルストアB', type: 'purchase' },
  { id: 3, name: 'サンプルストアC', type: 'purchase' },
  { id: 4, name: 'サンプルサブスクA', type: 'subscription' },
  { id: 5, name: 'サンプルサブスクB', type: 'subscription' },
  { id: 6, name: 'サンプルSNSA', type: 'social_media' },
  { id: 7, name: 'サンプルSNSB', type: 'social_media' }
];

describe('mapPlatformToResponse', () => {
  it('数値IDを文字列に変換する', () => {
    const result = mapPlatformToResponse({ id: 1, name: 'サンプルストアA', type: 'purchase' });
    expect(result.id).toBe('1');
  });

  it('iconPath をそのまま返す（変更確認でアイコンを出すため）', () => {
    const withIcon = mapPlatformToResponse({
      id: 1,
      name: 'サンプルストアA',
      type: 'purchase',
      iconPath: 'icons/platforms/1.webp'
    });
    expect(withIcon.iconPath).toBe('icons/platforms/1.webp');
    const noIcon = mapPlatformToResponse({
      id: 2,
      name: 'サンプルストアB',
      type: 'purchase',
      iconPath: null
    });
    expect(noIcon.iconPath).toBeNull();
  });

  it('name をそのまま返す', () => {
    const result = mapPlatformToResponse({ id: 1, name: 'サンプルストアA', type: 'purchase' });
    expect(result.name).toBe('サンプルストアA');
  });

  it('type フィールドを含む', () => {
    const purchase = mapPlatformToResponse({ id: 1, name: 'サンプルストアA', type: 'purchase' });
    expect(purchase.type).toBe('purchase');

    const subscription = mapPlatformToResponse({
      id: 4,
      name: 'サンプルサブスクA',
      type: 'subscription'
    });
    expect(subscription.type).toBe('subscription');

    const web = mapPlatformToResponse({ id: 6, name: 'サンプルSNSA', type: 'social_media' });
    expect(web.type).toBe('social_media');
  });
});

describe('filterPlatformsByType', () => {
  const mapped = MOCK_PLATFORMS.map(mapPlatformToResponse);

  it('purchase のみ返す', () => {
    const result = filterPlatformsByType(mapped, 'purchase');
    expect(result).toHaveLength(3);
    expect(result.every((p) => p.type === 'purchase')).toBe(true);
  });

  it('subscription のみ返す', () => {
    const result = filterPlatformsByType(mapped, 'subscription');
    expect(result).toHaveLength(2);
    expect(result.every((p) => p.type === 'subscription')).toBe(true);
  });

  it('一致なし時は空配列を返す', () => {
    const result = filterPlatformsByType([], 'purchase');
    expect(result).toHaveLength(0);
  });

  it('purchase フィルタ結果に subscription が含まれない', () => {
    const result = filterPlatformsByType(mapped, 'purchase');
    expect(result.some((p) => p.type === 'subscription')).toBe(false);
  });

  it('web のみ返す', () => {
    const result = filterPlatformsByType(mapped, 'social_media');
    expect(result).toHaveLength(2);
    expect(result.every((p) => p.type === 'social_media')).toBe(true);
  });

  it('purchase フィルタ結果に web が含まれない', () => {
    const result = filterPlatformsByType(mapped, 'purchase');
    expect(result.some((p) => p.type === 'social_media')).toBe(false);
  });
});
