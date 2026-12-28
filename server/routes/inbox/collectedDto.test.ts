// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { COLLECTED_SELECT, toCollectedDto, type CollectedRow } from './collectedDto';

function makeRow(provisional: boolean, purchasedAt: Date | null = null): CollectedRow {
  return {
    id: 1,
    platformId: 2,
    platform: { name: 'サイト', provisional },
    externalId: 'x1',
    url: 'https://example.com/x1',
    payload: JSON.stringify({ title: 't', creators: [], tagNames: [] }),
    thumbnailPath: null,
    moduleVersion: 3,
    missing: '[]',
    purchasedAt,
    collectedAt: new Date('2026-08-23T01:02:03.000Z'),
    receivedAt: new Date('2026-08-23T01:02:04.000Z'),
    fileSets: []
  };
}

describe('toCollectedDto の platformProvisional', () => {
  it('select が platform.provisional を引く', () => {
    expect(COLLECTED_SELECT.platform.select.provisional).toBe(true);
  });

  it('仮登録のプラットフォームなら true', () => {
    expect(toCollectedDto(makeRow(true), null).platformProvisional).toBe(true);
  });

  it('確認済みなら false', () => {
    expect(toCollectedDto(makeRow(false), null).platformProvisional).toBe(false);
  });
});

describe('toCollectedDto の purchased', () => {
  it('購入の事実があれば true', () => {
    const dto = toCollectedDto(makeRow(false, new Date('2026-08-01T00:00:00.000Z')), null);
    expect(dto.purchased).toBe(true);
  });

  it('購入の事実が無ければ false', () => {
    expect(toCollectedDto(makeRow(false), null).purchased).toBe(false);
  });

  it('日時そのものは載せない（金額系の枠は money:read）', () => {
    const dto = toCollectedDto(makeRow(false, new Date('2026-08-01T00:00:00.000Z')), null);
    expect(dto).not.toHaveProperty('purchasedAt');
  });
});
