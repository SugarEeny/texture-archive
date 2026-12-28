// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { publisherProfileEnvelopeSchema } from '../../server/helpers/inbox/publisherProfiles/publisherProfilesSchema';
import { buildCollectedItems } from './collectedEnvelopes';
import { buildPublisherEnvelopes } from './publisherEnvelopes';
import { NEW_NAMES, SEED_MASTER_NAMES, SEED_STORES } from './seedInboxNames';

const envs = buildPublisherEnvelopes();

describe('buildPublisherEnvelopes', () => {
  it('4〜5 件で、全てがスキーマを通る', () => {
    expect(envs.length).toBeGreaterThanOrEqual(4);
    expect(envs.length).toBeLessThanOrEqual(5);
    for (const e of envs) {
      const r = publisherProfileEnvelopeSchema.safeParse(e);
      expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
    }
  });

  it('購入サイトのものだけで、(platform, externalId) が重ならない', () => {
    const stores = new Set<string>(SEED_STORES);
    for (const e of envs) expect(stores.has(e.platform)).toBe(true);
    expect(new Set(envs.map((e) => `${e.platform}/${e.publisher.externalId}`)).size).toBe(
      envs.length
    );
  });

  it('全ての封筒に platformType: purchase が付く', () => {
    for (const e of envs) expect(e.platformType).toBe('purchase');
  });

  it('読みあり・なし、seed と同名・別名が混ざる', () => {
    expect(envs.some((e) => e.publisher.nameReading)).toBe(true);
    expect(envs.some((e) => !e.publisher.nameReading)).toBe(true);
    const names = envs.map((e) => e.publisher.name);
    expect(names.some((n) => (SEED_MASTER_NAMES.publishers as readonly string[]).includes(n))).toBe(
      true
    );
    expect(names.some((n) => (NEW_NAMES.publishers as readonly string[]).includes(n))).toBe(true);
  });

  it('採録の publisherExternalId は同じサイトのプロフィールを指す', () => {
    const keys = new Set(envs.map((e) => `${e.platform}/${e.publisher.externalId}`));
    const used = buildCollectedItems(new Date('2026-11-04T00:00:00.000Z')).filter(
      (i) => i.envelope.payload.publisherExternalId
    );
    expect(used.length).toBeGreaterThan(0);
    for (const i of used) {
      expect(
        keys.has(`${i.envelope.platform}/${i.envelope.payload.publisherExternalId}`),
        i.key
      ).toBe(true);
    }
  });

  it('決定的（同じ結果）', () => {
    expect(buildPublisherEnvelopes()).toEqual(envs);
  });
});
