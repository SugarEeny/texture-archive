import { describe, expect, it } from 'vitest';
import {
  compareCreatorProfile,
  type ComparisonMaster,
  type ComparisonProfile
} from './profileComparison';

const HASH_A = 'aaaaaaaaaaaa' + 'b'.repeat(52);
const HASH_B = 'cccccccccccc' + 'd'.repeat(52);
const ICON_A = '.inbox/creator-profiles/k/icon-aaaaaaaaaaaa.png';
const COVER_B = '.inbox/creator-profiles/k/cover-cccccccccccc.webp';

function profile(over: Partial<ComparisonProfile> = {}): ComparisonProfile {
  return {
    name: 'ねこ',
    links: [],
    iconPath: null,
    coverPath: null,
    adult: null,
    reflectedCreatorId: null,
    reflectedLinks: [],
    reflectedIconHash: null,
    reflectedCoverHash: null,
    ...over
  };
}

function master(over: Partial<ComparisonMaster> = {}): ComparisonMaster {
  return { id: 1, name: 'ねこ', links: [], iconPath: null, coverPath: null, adult: null, ...over };
}

const row = (rows: ReturnType<typeof compareCreatorProfile>, field: string) =>
  rows.find((r) => r.field === field);

describe('compareCreatorProfile', () => {
  it('行の並びは icon, cover, links, name, description, category, adult, userId', () => {
    const rows = compareCreatorProfile({ profile: profile(), master: null, creatorId: null });
    expect(rows.map((r) => r.field)).toEqual([
      'icon',
      'cover',
      'links',
      'name',
      'description',
      'category',
      'adult',
      'userId'
    ]);
  });

  describe('アイコン / カバー', () => {
    it('届いていなければ対応の有無にかかわらず notReflected', () => {
      const a = compareCreatorProfile({ profile: profile(), master: null, creatorId: null });
      const b = compareCreatorProfile({ profile: profile(), master: master(), creatorId: 1 });
      for (const rows of [a, b]) {
        expect(row(rows, 'icon')?.state).toBe('notReflected');
        expect(row(rows, 'cover')?.state).toBe('notReflected');
      }
    });

    it('対応が無ければ afterMapping', () => {
      const rows = compareCreatorProfile({
        profile: profile({ iconPath: ICON_A, coverPath: COVER_B }),
        master: null,
        creatorId: null
      });
      expect(row(rows, 'icon')?.state).toBe('afterMapping');
      expect(row(rows, 'cover')?.state).toBe('afterMapping');
    });

    it('マスタが空で覚えが無ければ willReflect', () => {
      const rows = compareCreatorProfile({
        profile: profile({ iconPath: ICON_A }),
        master: master(),
        creatorId: 1
      });
      expect(row(rows, 'icon')?.state).toBe('willReflect');
    });

    it('マスタに値があり覚えたハッシュと一致なら same', () => {
      const rows = compareCreatorProfile({
        profile: profile({ iconPath: ICON_A, reflectedCreatorId: 1, reflectedIconHash: HASH_A }),
        master: master({ iconPath: 'x/icon.png' }),
        creatorId: 1
      });
      expect(row(rows, 'icon')?.state).toBe('same');
    });

    it('マスタに値があり別画像なら masterHasValue', () => {
      const rows = compareCreatorProfile({
        profile: profile({ iconPath: ICON_A, reflectedCreatorId: 1, reflectedIconHash: HASH_B }),
        master: master({ iconPath: 'x/icon.png' }),
        creatorId: 1
      });
      expect(row(rows, 'icon')?.state).toBe('masterHasValue');
    });

    it('マスタが空で覚えたハッシュと一致なら notReflected（人が消した）', () => {
      const rows = compareCreatorProfile({
        profile: profile({
          coverPath: COVER_B,
          reflectedCreatorId: 1,
          reflectedCoverHash: HASH_B
        }),
        master: master(),
        creatorId: 1
      });
      expect(row(rows, 'cover')?.state).toBe('notReflected');
    });

    it('反映先が違えば覚えたハッシュは無効', () => {
      const empty = compareCreatorProfile({
        profile: profile({ iconPath: ICON_A, reflectedCreatorId: 2, reflectedIconHash: HASH_A }),
        master: master(),
        creatorId: 1
      });
      expect(row(empty, 'icon')?.state).toBe('willReflect');
      const withValue = compareCreatorProfile({
        profile: profile({ iconPath: ICON_A, reflectedCreatorId: 2, reflectedIconHash: HASH_A }),
        master: master({ iconPath: 'x/icon.png' }),
        creatorId: 1
      });
      expect(row(withValue, 'icon')?.state).toBe('masterHasValue');
    });

    it('壊れたファイル名は照合できず、覚えが無いものとして扱う', () => {
      for (const broken of ['.inbox/k/icon.png', '.inbox/k/icon-zzzz.png', '.inbox/k/']) {
        const rows = compareCreatorProfile({
          profile: profile({ iconPath: broken, reflectedCreatorId: 1, reflectedIconHash: HASH_A }),
          master: master(),
          creatorId: 1
        });
        expect(row(rows, 'icon')?.state).toBe('willReflect');
      }
    });

    it('覚えたハッシュが null なら一致しない', () => {
      const rows = compareCreatorProfile({
        profile: profile({ iconPath: ICON_A, reflectedCreatorId: 1 }),
        master: master(),
        creatorId: 1
      });
      expect(row(rows, 'icon')?.state).toBe('willReflect');
    });
  });

  describe('リンク', () => {
    const url1 = 'https://example.com/a';
    const url2 = 'https://example.com/b';

    it('対応が無ければ afterMapping（届いていれば）', () => {
      const rows = compareCreatorProfile({
        profile: profile({ links: [url1] }),
        master: null,
        creatorId: null
      });
      expect(row(rows, 'links')?.state).toBe('afterMapping');
    });

    it('届いていなければ notReflected', () => {
      const rows = compareCreatorProfile({ profile: profile(), master: master(), creatorId: 1 });
      expect(row(rows, 'links')).toEqual({ field: 'links', state: 'notReflected', addCount: 0 });
      const noMapping = compareCreatorProfile({
        profile: profile(),
        master: null,
        creatorId: null
      });
      expect(row(noMapping, 'links')?.state).toBe('notReflected');
    });

    it('足す URL があれば willAdd と件数', () => {
      const rows = compareCreatorProfile({
        profile: profile({ links: [url1, url2] }),
        master: master({ links: [{ url: url1, sortOrder: 0 }] }),
        creatorId: 1
      });
      expect(row(rows, 'links')).toEqual({ field: 'links', state: 'willAdd', addCount: 1 });
    });

    it('全部既存なら same', () => {
      const rows = compareCreatorProfile({
        profile: profile({ links: [url1] }),
        master: master({ links: [{ url: url1, sortOrder: 0 }] }),
        creatorId: 1
      });
      expect(row(rows, 'links')).toEqual({ field: 'links', state: 'same', addCount: 0 });
    });

    it('人が消した（覚えている）URL は足さないので same', () => {
      const rows = compareCreatorProfile({
        profile: profile({ links: [url1], reflectedCreatorId: 1, reflectedLinks: [url1] }),
        master: master(),
        creatorId: 1
      });
      expect(row(rows, 'links')?.state).toBe('same');
    });

    it('付け替えたら覚えた URL は無効で willAdd', () => {
      const rows = compareCreatorProfile({
        profile: profile({ links: [url1], reflectedCreatorId: 2, reflectedLinks: [url1] }),
        master: master(),
        creatorId: 1
      });
      expect(row(rows, 'links')).toEqual({ field: 'links', state: 'willAdd', addCount: 1 });
    });
  });

  describe('名前', () => {
    it('NFC で一致なら same', () => {
      const rows = compareCreatorProfile({
        profile: profile({ name: 'が'.normalize('NFD') }),
        master: master({ name: 'が'.normalize('NFC') }),
        creatorId: 1
      });
      expect(row(rows, 'name')?.state).toBe('same');
    });

    it('違えば notReflected', () => {
      const rows = compareCreatorProfile({
        profile: profile({ name: 'いぬ' }),
        master: master(),
        creatorId: 1
      });
      expect(row(rows, 'name')?.state).toBe('notReflected');
    });

    it('比較相手が無ければ notReflected', () => {
      const rows = compareCreatorProfile({ profile: profile(), master: null, creatorId: null });
      expect(row(rows, 'name')?.state).toBe('notReflected');
    });
  });

  describe('成人向け', () => {
    const state = (received: boolean | null, m: boolean | null | 'none') =>
      row(
        compareCreatorProfile(
          m === 'none'
            ? { profile: profile({ adult: received }), master: null, creatorId: null }
            : { profile: profile({ adult: received }), master: master({ adult: m }), creatorId: 1 }
        ),
        'adult'
      )?.state;

    it('届いた値が無ければ notReflected（対応の有無によらない）', () => {
      expect(state(null, 'none')).toBe('notReflected');
      expect(state(null, true)).toBe('notReflected');
    });

    it('対応が無ければ afterMapping', () => {
      expect(state(true, 'none')).toBe('afterMapping');
    });

    it('マスタが未設定なら willReflect（false も反映する）', () => {
      expect(state(true, null)).toBe('willReflect');
      expect(state(false, null)).toBe('willReflect');
    });

    it('マスタと同じなら same、違えば masterHasValue（上書きしない）', () => {
      expect(state(true, true)).toBe('same');
      expect(state(false, false)).toBe('same');
      expect(state(true, false)).toBe('masterHasValue');
      expect(state(false, true)).toBe('masterHasValue');
    });
  });

  it('紹介文・カテゴリ・ユーザー ID は常に notReflected', () => {
    const rows = compareCreatorProfile({ profile: profile(), master: master(), creatorId: 1 });
    for (const f of ['description', 'category', 'userId']) {
      expect(row(rows, f)).toEqual({ field: f, state: 'notReflected', addCount: 0 });
    }
  });
});
