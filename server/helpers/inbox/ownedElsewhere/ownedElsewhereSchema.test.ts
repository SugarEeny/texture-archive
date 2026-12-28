import { describe, expect, it } from 'vitest';
import { OWNED_ELSEWHERE_MAX_WORKS, ownedElsewhereQuerySchema } from './ownedElsewhereSchema';

const minimal = { platform: 'siteA', externalId: 'p1', title: '魔女の旅' };

describe('ownedElsewhereQuerySchema', () => {
  it('最小の照会が通る', () => {
    expect(ownedElsewhereQuerySchema.safeParse({ works: [minimal] }).success).toBe(true);
  });

  it('採録の payload と同じ値（creators の sourceRole 含む）が通る', () => {
    const r = ownedElsewhereQuerySchema.safeParse({
      works: [
        {
          ...minimal,
          publisher: 'サークル',
          publisherExternalId: 'pub1',
          primaryCreator: '作者',
          primaryCreatorExternalId: 'c1',
          creators: [{ name: '作者', sourceRole: 'イラスト' }]
        }
      ]
    });
    expect(r.success).toBe(true);
  });

  it('works は 0 件・上限超過で失敗、上限ちょうどは通る', () => {
    expect(ownedElsewhereQuerySchema.safeParse({ works: [] }).success).toBe(false);
    const many = (n: number) => ({ works: Array.from({ length: n }, () => minimal) });
    expect(ownedElsewhereQuerySchema.safeParse(many(OWNED_ELSEWHERE_MAX_WORKS)).success).toBe(true);
    expect(ownedElsewhereQuerySchema.safeParse(many(OWNED_ELSEWHERE_MAX_WORKS + 1)).success).toBe(
      false
    );
  });

  it('知らないキーは失敗（strict）', () => {
    expect(ownedElsewhereQuerySchema.safeParse({ works: [minimal], x: 1 }).success).toBe(false);
    expect(ownedElsewhereQuerySchema.safeParse({ works: [{ ...minimal, x: 1 }] }).success).toBe(
      false
    );
  });

  it('title の欠落・空文字は失敗', () => {
    const { title: _t, ...noTitle } = minimal;
    expect(ownedElsewhereQuerySchema.safeParse({ works: [noTitle] }).success).toBe(false);
    expect(
      ownedElsewhereQuerySchema.safeParse({ works: [{ ...minimal, title: '  ' }] }).success
    ).toBe(false);
  });
});
