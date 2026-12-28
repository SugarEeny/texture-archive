import { describe, expect, it } from 'vitest';
import { COLLECTED_LIMITS } from '../collectedSchema';
import { publisherProfileEnvelopeSchema } from './publisherProfilesSchema';

const base = { platform: 'site', publisher: { externalId: 'RG001', name: 'サークル' } };
const withPublisher = (extra: Record<string, unknown>) => ({
  ...base,
  publisher: { ...base.publisher, ...extra }
});
const paths = (input: unknown): string[] => {
  const r = publisherProfileEnvelopeSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.path.join('.'));
};

describe('publisherProfileEnvelopeSchema', () => {
  it('最小の封筒を通す', () => {
    expect(publisherProfileEnvelopeSchema.safeParse(base).success).toBe(true);
  });

  it('全項目を通す', () => {
    const r = publisherProfileEnvelopeSchema.safeParse(
      withPublisher({ nameReading: 'さーくる', icon: 'AAAA' })
    );
    expect(r.success).toBe(true);
  });

  it('文字列は trim + NFC される', () => {
    const r = publisherProfileEnvelopeSchema.parse({
      platform: ' site ',
      publisher: {
        externalId: ' A1 ',
        name: ' が '.normalize('NFD'),
        nameReading: ' よみ '
      }
    });
    expect(r.platform).toBe('site');
    expect(r.publisher.externalId).toBe('A1');
    expect(r.publisher.name).toBe('が'.normalize('NFC'));
    expect(r.publisher.nameReading).toBe('よみ');
  });

  describe('strict', () => {
    it('封筒の未知キーは失敗', () => {
      expect(publisherProfileEnvelopeSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
    });
    it('publisher の未知キーは失敗', () => {
      expect(publisherProfileEnvelopeSchema.safeParse(withPublisher({ extra: 1 })).success).toBe(
        false
      );
    });
    it('cover は失敗', () => {
      expect(
        publisherProfileEnvelopeSchema.safeParse(withPublisher({ cover: 'AAAA' })).success
      ).toBe(false);
    });
  });

  describe('必須・空', () => {
    it('platform 欠けは失敗', () => {
      expect(publisherProfileEnvelopeSchema.safeParse({ publisher: base.publisher }).success).toBe(
        false
      );
    });
    it('publisher.externalId / name 欠けは失敗', () => {
      expect(
        publisherProfileEnvelopeSchema.safeParse({ platform: 'x', publisher: { name: 'a' } })
          .success
      ).toBe(false);
      expect(
        publisherProfileEnvelopeSchema.safeParse({ platform: 'x', publisher: { externalId: 'a' } })
          .success
      ).toBe(false);
    });
    it('空文字・空白のみは失敗（nameReading も）', () => {
      expect(paths(withPublisher({ name: '  ' }))).toContain('publisher.name');
      expect(paths(withPublisher({ externalId: '' }))).toContain('publisher.externalId');
      expect(paths(withPublisher({ nameReading: '' }))).toContain('publisher.nameReading');
    });
    it('200 字超は失敗', () => {
      expect(paths(withPublisher({ name: 'a'.repeat(201) }))).toContain('publisher.name');
    });
  });

  describe('icon', () => {
    it('文字列でなければ失敗し、パスは publisher.icon', () => {
      expect(paths(withPublisher({ icon: 1 }))).toEqual(['publisher.icon']);
    });
    it('上限（プロフィール画像の上限）ちょうどは通る', () => {
      const max = 'A'.repeat(COLLECTED_LIMITS.profileImageBase64);
      expect(publisherProfileEnvelopeSchema.safeParse(withPublisher({ icon: max })).success).toBe(
        true
      );
    });
    it('上限を超えると失敗し、パスは publisher.icon', () => {
      const big = 'A'.repeat(COLLECTED_LIMITS.profileImageBase64 + 1);
      expect(paths(withPublisher({ icon: big }))).toEqual(['publisher.icon']);
    });
  });
});

describe('publisherProfileEnvelopeSchema platformType', () => {
  it('省略できる（更新前の拡張を弾かない）', () => {
    expect(publisherProfileEnvelopeSchema.safeParse(base).success).toBe(true);
  });

  it.each(['purchase', 'subscription', 'social_media'])('%s を受理する', (platformType) => {
    expect(publisherProfileEnvelopeSchema.parse({ ...base, platformType }).platformType).toBe(
      platformType
    );
  });

  it('表に無い値・文字列以外は拒否する', () => {
    expect(paths({ ...base, platformType: 'shop' })).toEqual(['platformType']);
    expect(paths({ ...base, platformType: 1 })).toEqual(['platformType']);
  });
});
