// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { collectedEnvelopeSchema } from '../../server/helpers/inbox/collectedSchema';
import { validateCollectedThumbnail } from '../../server/helpers/inbox/collectedThumbnail';
import { creatorProfileEnvelopeSchema } from '../../server/helpers/inbox/creatorProfiles/creatorProfilesSchema';
import { plansEnvelopeSchema } from '../../server/helpers/inbox/plans/plansSchema';
import { publisherProfileEnvelopeSchema } from '../../server/helpers/inbox/publisherProfiles/publisherProfilesSchema';
import { buildCollectedItems, type SeedCollectedItem } from './collectedEnvelopes';
import { buildCreatorEnvelopes, type SeedCreatorEnvelopes } from './creatorEnvelopes';
import {
  withCollectedImages,
  withCreatorImages,
  withPublisherImages,
  renderSeedImage,
  IMAGE_SIZES
} from './inboxImages';
import { buildPublisherEnvelopes } from './publisherEnvelopes';

const BASE = new Date('2026-11-04T03:00:00.000Z');
let items: SeedCollectedItem[];
let creators: SeedCreatorEnvelopes;

beforeAll(async () => {
  items = await withCollectedImages(buildCollectedItems(BASE));
  creators = await withCreatorImages(buildCreatorEnvelopes(BASE));
});

describe('withCollectedImages', () => {
  it('付けた画像は全て保存側の検証を通り、合成後もスキーマを通る', () => {
    const withThumb = items.filter((i) => i.envelope.thumbnail !== undefined);
    expect(withThumb.length).toBeGreaterThan(0);
    for (const i of withThumb) {
      expect(() => validateCollectedThumbnail(i.envelope.thumbnail as string), i.key).not.toThrow();
    }
    for (const i of items) {
      const r = collectedEnvelopeSchema.safeParse(i.envelope);
      expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
    }
  });

  it('png と jpeg が混ざり、ありとなしが混ざる', () => {
    const formats = new Set(
      items
        .filter((i) => i.envelope.thumbnail)
        .map((i) => validateCollectedThumbnail(i.envelope.thumbnail as string).format)
    );
    expect(formats).toEqual(new Set(['png', 'jpeg']));
    expect(items.some((i) => i.envelope.thumbnail === undefined)).toBe(true);
  });

  it('壊れた採録と無しの再投函には付けず、kept になる再投函の 1 件だけに付ける', () => {
    for (const i of items.filter((x) => x.scenarios.includes('broken'))) {
      expect(i.envelope.thumbnail).toBeUndefined();
    }
    expect(
      items.find((i) => i.scenarios.includes('updatedSecond'))?.envelope.thumbnail
    ).toBeUndefined();
    expect(
      items.find((i) => i.scenarios.includes('keptOlderSecond'))?.envelope.thumbnail
    ).toBeDefined();
  });

  it('決定的（同じ入力で同じ画像）', async () => {
    const again = await withCollectedImages(buildCollectedItems(BASE));
    expect(again).toEqual(items);
  });
});

describe('withCreatorImages', () => {
  it('バナー・アイコン・カバーが保存側の検証を通り、スキーマも通る', () => {
    for (const e of creators.plans) {
      expect(plansEnvelopeSchema.safeParse(e).success).toBe(true);
      for (const p of e.plans) {
        if (p.image) expect(() => validateCollectedThumbnail(p.image as string)).not.toThrow();
      }
    }
    for (const e of creators.profiles) {
      expect(creatorProfileEnvelopeSchema.safeParse(e).success).toBe(true);
      for (const img of [e.creator.icon, e.creator.cover]) {
        if (img) expect(() => validateCollectedThumbnail(img)).not.toThrow();
      }
    }
  });

  it('バナーあり/なし、アイコンあり/なし、カバーあり/なしが混ざる', () => {
    const plans = creators.plans.flatMap((e) => e.plans);
    expect(plans.some((p) => p.image)).toBe(true);
    expect(plans.some((p) => !p.image)).toBe(true);
    const cs = creators.profiles.map((p) => p.creator);
    expect(cs.some((c) => c.icon) && cs.some((c) => !c.icon)).toBe(true);
    expect(cs.some((c) => c.cover) && cs.some((c) => !c.cover)).toBe(true);
  });
});

describe('withPublisherImages', () => {
  it('アイコンが検証を通り、ありとなしが混ざる', async () => {
    const envs = await withPublisherImages(buildPublisherEnvelopes());
    for (const e of envs) {
      expect(publisherProfileEnvelopeSchema.safeParse(e).success).toBe(true);
      if (e.publisher.icon) {
        expect(() => validateCollectedThumbnail(e.publisher.icon as string)).not.toThrow();
      }
    }
    expect(envs.some((e) => e.publisher.icon)).toBe(true);
    expect(envs.some((e) => !e.publisher.icon)).toBe(true);
  });
});

describe('renderSeedImage', () => {
  it('同じ入力で同じバイト列、鍵が違えば別の絵', async () => {
    const a = await renderSeedImage('x', IMAGE_SIZES.icon, 'ラベル');
    expect((await renderSeedImage('x', IMAGE_SIZES.icon, 'ラベル')).equals(a)).toBe(true);
    expect((await renderSeedImage('y', IMAGE_SIZES.icon, 'ラベル')).equals(a)).toBe(false);
  });
});
