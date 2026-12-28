import { afterEach, describe, expect, it, vi } from 'vitest';
import { isNewContent, type NewBadgeCriteria, type NewBadgeTarget } from './newBadge';

const SETTING: NewBadgeCriteria = {
  enabled: true,
  days: 7,
  basis: 'created',
  hideOpened: true
};

/** 端末ローカルの日時（TZ を差し替えたあとに作る） */
const localNoon = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12, 0, 0);

const target = (over: Partial<NewBadgeTarget> = {}): NewBadgeTarget => ({
  createdAt: new Date(2026, 11, 13, 9, 0, 0).toISOString(),
  releaseDate: null,
  hasOwnProgress: false,
  ...over
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('isNewContent', () => {
  it('期間内の作品は新着', () => {
    expect(isNewContent(target(), SETTING, localNoon(2026, 12, 13))).toBe(true);
  });

  it('表示 OFF なら出さない', () => {
    expect(isNewContent(target(), { ...SETTING, enabled: false }, localNoon(2026, 12, 13))).toBe(
      false
    );
  });

  it('開いた作品は hideOpened のときだけ外す', () => {
    const opened = target({ hasOwnProgress: true });
    expect(isNewContent(opened, SETTING, localNoon(2026, 12, 13))).toBe(false);
    expect(isNewContent(opened, { ...SETTING, hideOpened: false }, localNoon(2026, 12, 13))).toBe(
      true
    );
  });

  it('登録日: n 日前の 0 時ちょうどは入り、その前日の終わりは入らない', () => {
    const now = localNoon(2026, 12, 13);
    // 7 日 = 12/7〜12/13
    const first = target({ createdAt: new Date(2026, 11, 7, 0, 0, 0).toISOString() });
    const before = target({ createdAt: new Date(2026, 11, 6, 23, 59, 59).toISOString() });
    expect(isNewContent(first, SETTING, now)).toBe(true);
    expect(isNewContent(before, SETTING, now)).toBe(false);
  });

  it('登録日は端末の TZ の暦で数える', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    // UTC 12/6 16:00 = 東京 12/7 01:00 → 東京の端末では 12/7 に登録した作品
    const item = target({ createdAt: '2026-12-06T16:00:00.000Z' });
    expect(isNewContent(item, SETTING, localNoon(2026, 12, 13))).toBe(true);
  });

  it('発売日基準: 発売日の無い作品は出さない', () => {
    const basis = { ...SETTING, basis: 'release' as const };
    expect(isNewContent(target(), basis, localNoon(2026, 12, 13))).toBe(false);
  });

  it('発売日基準: 暦の日付のまま比べ、西の端末でも前日にずれない', () => {
    vi.stubEnv('TZ', 'America/New_York');
    const basis = { ...SETTING, basis: 'release' as const };
    // 12/7 は期間の初日。端末の TZ で読むと 12/6 になって外れてしまう
    const item = target({ releaseDate: '2026-12-07T00:00:00.000Z' });
    expect(isNewContent(item, basis, localNoon(2026, 12, 13))).toBe(true);
    const old = target({ releaseDate: '2026-12-06T00:00:00.000Z' });
    expect(isNewContent(old, basis, localNoon(2026, 12, 13))).toBe(false);
  });

  it('未来の発売日（予約）は出さない', () => {
    const basis = { ...SETTING, basis: 'release' as const };
    const item = target({ releaseDate: '2026-12-20T00:00:00.000Z' });
    expect(isNewContent(item, basis, localNoon(2026, 12, 13))).toBe(false);
  });
});
