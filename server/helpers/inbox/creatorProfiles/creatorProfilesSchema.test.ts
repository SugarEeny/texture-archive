import { describe, expect, it } from 'vitest';
import { COLLECTED_LIMITS } from '../collectedSchema';
import { MAX_PROFILE_IMAGE_BYTES } from '../collectedThumbnail';
import { creatorProfileEnvelopeSchema } from './creatorProfilesSchema';

const base = { platform: 'fanbox', creator: { externalId: 'c1', name: '作者' } };
const withCreator = (extra: Record<string, unknown>) => ({
  ...base,
  creator: { ...base.creator, ...extra }
});
const messages = (input: unknown): string[] => {
  const r = creatorProfileEnvelopeSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe('creatorProfileEnvelopeSchema', () => {
  it('最小の封筒を通す', () => {
    expect(creatorProfileEnvelopeSchema.safeParse(base).success).toBe(true);
  });

  it('全項目を通す', () => {
    const r = creatorProfileEnvelopeSchema.safeParse(
      withCreator({
        userId: 'u',
        description: '説明',
        links: ['https://example.com/a'],
        adult: false,
        category: 'illust',
        icon: 'AAAA',
        cover: 'BBBB'
      })
    );
    expect(r.success).toBe(true);
  });

  describe('strict', () => {
    it('封筒の未知キーは失敗', () => {
      expect(creatorProfileEnvelopeSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
    });
    it('creator の未知キーは失敗', () => {
      expect(creatorProfileEnvelopeSchema.safeParse(withCreator({ extra: 1 })).success).toBe(false);
    });
    it('profileImages は失敗', () => {
      expect(
        creatorProfileEnvelopeSchema.safeParse(withCreator({ profileImages: [] })).success
      ).toBe(false);
    });
  });

  describe('必須', () => {
    it('platform 欠けは失敗', () => {
      expect(creatorProfileEnvelopeSchema.safeParse({ creator: base.creator }).success).toBe(false);
    });
    it('creator.externalId / name 欠けは失敗', () => {
      expect(
        creatorProfileEnvelopeSchema.safeParse({ platform: 'x', creator: { name: 'a' } }).success
      ).toBe(false);
      expect(
        creatorProfileEnvelopeSchema.safeParse({ platform: 'x', creator: { externalId: 'a' } })
          .success
      ).toBe(false);
    });
    it('空の name / userId / category は失敗、201 字も失敗', () => {
      expect(messages(withCreator({ name: '  ' }))).toContain('creator.name は空にできません');
      expect(messages(withCreator({ userId: '' }))).toContain('creator.userId は空にできません');
      expect(messages(withCreator({ category: '' }))).toContain(
        'creator.category は空にできません'
      );
      expect(
        creatorProfileEnvelopeSchema.safeParse(withCreator({ name: 'a'.repeat(201) })).success
      ).toBe(false);
    });
  });

  describe('links', () => {
    it('絶対 URL を正規化して通す（ホスト名は小文字）', () => {
      const r = creatorProfileEnvelopeSchema.parse(
        withCreator({ links: ['HTTPS://Example.COM/a'] })
      );
      expect(r.creator.links).toEqual(['https://example.com/a']);
    });
    it('スキーム無し・http(s) 以外は欄の位置つきで失敗', () => {
      expect(messages(withCreator({ links: ['https://ok.example', 'example.com/a'] }))).toEqual([
        'creator.links[1] は http(s) の絶対 URL で指定してください'
      ]);
      expect(messages(withCreator({ links: ['javascript:alert(1)'] })).length).toBe(1);
      expect(messages(withCreator({ links: ['ftp://example.com'] })).length).toBe(1);
    });
    it('30 件は通り 31 件は失敗', () => {
      const mk = (n: number) => Array.from({ length: n }, (_, i) => `https://example.com/${i}`);
      expect(creatorProfileEnvelopeSchema.safeParse(withCreator({ links: mk(30) })).success).toBe(
        true
      );
      expect(creatorProfileEnvelopeSchema.safeParse(withCreator({ links: mk(31) })).success).toBe(
        false
      );
    });
    it('1 要素 2,000 字まで', () => {
      const long = `https://example.com/${'a'.repeat(2000)}`;
      expect(creatorProfileEnvelopeSchema.safeParse(withCreator({ links: [long] })).success).toBe(
        false
      );
    });
    it('正規化後の重複は失敗にせず先勝ちで畳む（順序は保つ）', () => {
      const r = creatorProfileEnvelopeSchema.parse(
        withCreator({
          links: [
            'https://b.example/',
            'https://A.example/x',
            'https://B.example/',
            'https://a.example/x'
          ]
        })
      );
      expect(r.creator.links).toEqual(['https://b.example/', 'https://a.example/x']);
    });
    it('空配列は通る', () => {
      expect(creatorProfileEnvelopeSchema.parse(withCreator({ links: [] })).creator.links).toEqual(
        []
      );
    });
  });

  describe('accounts', () => {
    const account = { platform: 'サイトB', externalId: '100', basis: 'link' };

    it('同じサイト・ID が 2 度あれば 1 つにし、サイト自身が示すほうを残す', () => {
      const accounts = [account, { ...account, basis: 'site' }, account];
      expect(
        creatorProfileEnvelopeSchema.parse(withCreator({ accounts })).creator.accounts
      ).toEqual([{ ...account, basis: 'site' }]);
    });

    it('根拠が表に無い・ID が無い・知らないキー・31 件は拒否する', () => {
      const bad = [
        [{ ...account, basis: 'name' }],
        [{ platform: 'サイトB', basis: 'link' }],
        [{ ...account, url: 'https://example.com' }],
        Array.from({ length: 31 }, (_, i) => ({ ...account, externalId: String(i) }))
      ];
      for (const accounts of bad) {
        expect(creatorProfileEnvelopeSchema.safeParse(withCreator({ accounts })).success).toBe(
          false
        );
      }
    });
  });

  describe('description', () => {
    it('5,000 字は通り 5,001 字は失敗', () => {
      expect(
        creatorProfileEnvelopeSchema.safeParse(withCreator({ description: 'あ'.repeat(5000) }))
          .success
      ).toBe(true);
      expect(
        creatorProfileEnvelopeSchema.safeParse(withCreator({ description: 'あ'.repeat(5001) }))
          .success
      ).toBe(false);
    });
    it('改行を残し前後だけ trim する', () => {
      const r = creatorProfileEnvelopeSchema.parse(
        withCreator({ description: '\n 一行目\n\n二行目 \n' })
      );
      expect(r.creator.description).toBe('一行目\n\n二行目');
    });
  });

  describe('NFC', () => {
    const nfc = 'ポ';
    const nfd = nfc.normalize('NFD');
    it('前提: NFD と NFC は別の文字列', () => {
      expect(nfd).not.toBe(nfc);
    });
    it('name / userId / category / description / platform を NFC にする', () => {
      const r = creatorProfileEnvelopeSchema.parse({
        platform: nfd,
        creator: { externalId: 'c', name: nfd, userId: nfd, category: nfd, description: nfd }
      });
      expect(r.platform).toBe(nfc);
      expect(r.creator.name).toBe(nfc);
      expect(r.creator.userId).toBe(nfc);
      expect(r.creator.category).toBe(nfc);
      expect(r.creator.description).toBe(nfc);
    });
  });

  describe('icon / cover', () => {
    it('上限はサムネイルより大きく、10 MiB の画像の base64 が収まる', () => {
      expect(COLLECTED_LIMITS.profileImageBase64).toBeGreaterThan(COLLECTED_LIMITS.thumbnailBase64);
      expect(COLLECTED_LIMITS.profileImageBase64).toBeGreaterThanOrEqual(
        Math.ceil(MAX_PROFILE_IMAGE_BYTES / 3) * 4
      );
    });

    it('上限ちょうどは通り、超えると失敗', () => {
      const max = COLLECTED_LIMITS.profileImageBase64;
      expect(
        creatorProfileEnvelopeSchema.safeParse(
          withCreator({ icon: 'A'.repeat(max), cover: 'A'.repeat(max) })
        ).success
      ).toBe(true);
      expect(messages(withCreator({ icon: 'A'.repeat(max + 1) }))).toContain(
        'creator.icon が大きすぎます'
      );
      expect(messages(withCreator({ cover: 'A'.repeat(max + 1) }))).toContain(
        'creator.cover が大きすぎます'
      );
    });
  });

  it('adult は真偽値のみ', () => {
    expect(creatorProfileEnvelopeSchema.safeParse(withCreator({ adult: 'yes' })).success).toBe(
      false
    );
  });
});

describe('creatorProfileEnvelopeSchema platformType', () => {
  it('省略できる（更新前の拡張を弾かない）', () => {
    expect(creatorProfileEnvelopeSchema.safeParse(base).success).toBe(true);
  });

  it.each(['purchase', 'subscription', 'social_media'])('%s を受理する', (platformType) => {
    expect(creatorProfileEnvelopeSchema.parse({ ...base, platformType }).platformType).toBe(
      platformType
    );
  });

  it('表に無い値・文字列以外は拒否する', () => {
    expect(messages({ ...base, platformType: 'shop' })).toHaveLength(1);
    expect(messages({ ...base, platformType: 1 }).length).toBeGreaterThan(0);
  });
});
