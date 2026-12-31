import { describe, expect, it } from 'vitest';
import { SECTION_PAGES } from './sectionPageDefs';
import { INBOX_COUNT_KEY, hasUnseenInbox, inboxBadges, withInboxBadges } from './inboxSectionPages';
import { resolveNavLocation } from './sidebarPages';

const COUNTS = { metadata: 12, creators: 3, publishers: 2 };

describe('inboxSectionPages', () => {
  // 取り込みのページを足したのに対応表を忘れると、そのページだけ件数も点も出ない
  it('取り込みのページに件数の種類が対応している（タグとフォルダからの取り込みは持たない）', () => {
    const missing = (SECTION_PAGES.inbox ?? []).filter((page) => !INBOX_COUNT_KEY[page.to]);
    expect(missing.map((page) => page.to)).toEqual(['/inbox/tags', '/inbox/folders']);
  });

  it('inboxBadges はページの to をキーに件数を返す', () => {
    expect(inboxBadges(COUNTS)).toEqual({
      '/inbox': 12,
      '/inbox/creators': 3,
      '/inbox/publishers': 2
    });
  });

  it('inboxBadges は件数が無ければ空', () => {
    expect(inboxBadges(null)).toEqual({});
  });

  it('withInboxBadges は location に badges と attention を足す', () => {
    const loc = resolveNavLocation('/inbox/creators', '');
    if (!loc) throw new Error('unresolved');
    const r = withInboxBadges(loc, COUNTS, '/inbox/creators');
    expect(r.section).toBe(loc.section);
    expect(r.badges).toEqual(inboxBadges(COUNTS));
    expect(r.attention).toBe(true);
    expect(withInboxBadges(loc, null, '/inbox/creators')).toMatchObject({
      badges: {},
      attention: false
    });
  });

  describe('hasUnseenInbox', () => {
    it('見ている種類の件数は数えない', () => {
      expect(hasUnseenInbox({ metadata: 0, creators: 3, publishers: 0 }, '/inbox/creators')).toBe(
        false
      );
      expect(hasUnseenInbox(COUNTS, '/inbox/creators')).toBe(true);
      expect(hasUnseenInbox({ metadata: 0, creators: 0, publishers: 2 }, '/inbox/publishers')).toBe(
        false
      );
      expect(hasUnseenInbox({ metadata: 0, creators: 0, publishers: 2 }, '/inbox/creators')).toBe(
        true
      );
    });

    // 採録の反映画面は作品の続きなので、作品を見ている扱い
    it('/inbox/apply では作品を除く', () => {
      expect(hasUnseenInbox({ metadata: 5, creators: 0, publishers: 0 }, '/inbox/apply')).toBe(
        false
      );
      expect(hasUnseenInbox({ metadata: 5, creators: 1, publishers: 0 }, '/inbox/apply')).toBe(
        true
      );
    });

    it('取り込みの外では全種類が対象', () => {
      expect(hasUnseenInbox({ metadata: 0, creators: 1, publishers: 0 }, '/contents')).toBe(true);
      expect(hasUnseenInbox({ metadata: 0, creators: 0, publishers: 0 }, '/contents')).toBe(false);
    });

    it('件数が無ければ false', () => {
      expect(hasUnseenInbox(null, '/inbox')).toBe(false);
    });
  });
});
