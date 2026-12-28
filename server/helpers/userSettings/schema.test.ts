// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  homeSettingSchema,
  newBadgeSettingSchema,
  bookmarkListPlaybackSettingSchema,
  sharedVisibilitySettingSchema,
  defaultUserSettings
} from './schema';

/**
 * `/`（アプリの入口）の行き先。判別ユニオンなので「kind を見れば必要なフィールドが決まる」
 * ことをここで固定する。値が壊れていても API を落とさないのは store 側の責務（parseOr）。
 */
describe('homeSettingSchema', () => {
  it('既定は「すべての作品」', () => {
    // 使い始めは作品を足す所から始まるので、空のダッシュボードではなく一覧へ着地させる
    expect(defaultUserSettings.home).toEqual({ kind: 'contents' });
    expect(homeSettingSchema.parse(defaultUserSettings.home)).toEqual({ kind: 'contents' });
  });

  it('作品一覧を受理する', () => {
    expect(homeSettingSchema.parse({ kind: 'contents' })).toEqual({ kind: 'contents' });
  });

  it('ダッシュボード指定を受理する（id は cuid なので文字列）', () => {
    const value = { kind: 'dashboard', dashboardId: 'clx0000000000000000000000' };
    expect(homeSettingSchema.parse(value)).toEqual(value);
  });

  it('未知の kind は拒否する', () => {
    expect(() => homeSettingSchema.parse({ kind: 'stats' })).toThrow();
  });

  it('kind が無い / 文字列でない場合は拒否する', () => {
    expect(() => homeSettingSchema.parse({})).toThrow();
    expect(() => homeSettingSchema.parse({ kind: 1 })).toThrow();
    expect(() => homeSettingSchema.parse(null)).toThrow();
  });

  it('dashboard は dashboardId 必須（空文字も不可）', () => {
    expect(() => homeSettingSchema.parse({ kind: 'dashboard' })).toThrow();
    expect(() => homeSettingSchema.parse({ kind: 'dashboard', dashboardId: '' })).toThrow();
  });

  // .strict(): 余計なキーを保存させない（後から意味を持たせた時に古い値が悪さをしないため）
  it('余計なキーは拒否する', () => {
    expect(() => homeSettingSchema.parse({ kind: 'contents', dashboardId: 'x' })).toThrow();
    expect(() => homeSettingSchema.parse({ kind: 'first-dashboard', extra: 1 })).toThrow();
  });
});

describe('newBadgeSettingSchema', () => {
  const DEFAULT = { enabled: true, days: 7, basis: 'created', hideOpened: true };

  it('既定値は 有効 / 7 日 / 登録日基準 / 開いた作品は隠す', () => {
    expect(defaultUserSettings.newBadge).toEqual(DEFAULT);
    expect(newBadgeSettingSchema.parse({})).toEqual(DEFAULT);
  });

  it('一部のキーだけでも残りは既定で補われる', () => {
    expect(newBadgeSettingSchema.parse({ days: 30 })).toEqual({ ...DEFAULT, days: 30 });
  });

  it('範囲の端（1 と 365）と basis=release は受け付ける', () => {
    expect(newBadgeSettingSchema.parse({ days: 1 }).days).toBe(1);
    expect(newBadgeSettingSchema.parse({ days: 365 }).days).toBe(365);
    expect(newBadgeSettingSchema.parse({ basis: 'release' }).basis).toBe('release');
  });

  it.each([0, 366, -1, 7.5])('days=%s は拒否する', (days) => {
    expect(() => newBadgeSettingSchema.parse({ days })).toThrow();
  });

  it('basis の不正値は拒否する', () => {
    expect(() => newBadgeSettingSchema.parse({ basis: 'updated' })).toThrow();
  });

  it('型の違う値・余計なキーは拒否する', () => {
    expect(() => newBadgeSettingSchema.parse({ enabled: 'yes' })).toThrow();
    expect(() => newBadgeSettingSchema.parse({ hideOpened: 1 })).toThrow();
    expect(() => newBadgeSettingSchema.parse({ extra: 1 })).toThrow();
    expect(() => newBadgeSettingSchema.parse(null)).toThrow();
  });
});

describe('sharedVisibilitySettingSchema', () => {
  it('欠けたキーは既定値（表示する）で補われ、不正値・余計なキーは弾く', () => {
    const ALL_ON = { bookmarkLists: true, contentLists: true, playlists: true, dashboards: true };
    expect(defaultUserSettings.sharedVisibility).toEqual(ALL_ON);
    expect(sharedVisibilitySettingSchema.parse({})).toEqual(ALL_ON);
    expect(sharedVisibilitySettingSchema.parse({ bookmarkLists: false })).toEqual({
      ...ALL_ON,
      bookmarkLists: false
    });
    // 旧版の保存値（bookmarkLists だけ）が読め、後から足した欄は true で補われる
    expect(sharedVisibilitySettingSchema.parse({ bookmarkLists: false, playlists: false })).toEqual(
      { ...ALL_ON, bookmarkLists: false, playlists: false }
    );
    expect(() => sharedVisibilitySettingSchema.parse({ bookmarkLists: 'no' })).toThrow();
    expect(() => sharedVisibilitySettingSchema.parse({ extra: 1 })).toThrow();
  });
});

describe('bookmarkListPlaybackSettingSchema', () => {
  const DEFAULT = {
    point: 'manual',
    pointSeconds: 10,
    page: 'manual',
    pageSeconds: 10,
    keepPlaying: false,
    keepProgress: true
  };

  it('既定値は どちらも次へを待つ / 10 秒', () => {
    expect(defaultUserSettings.bookmarkListPlayback).toEqual(DEFAULT);
    expect(bookmarkListPlaybackSettingSchema.parse({})).toEqual(DEFAULT);
  });

  it('一部のキーだけでも残りは既定で補われる', () => {
    expect(bookmarkListPlaybackSettingSchema.parse({ point: 'file-end' })).toEqual({
      ...DEFAULT,
      point: 'file-end'
    });
  });

  it('keepPlaying は真偽値だけを受け、既定は false', () => {
    expect(bookmarkListPlaybackSettingSchema.parse({}).keepPlaying).toBe(false);
    expect(bookmarkListPlaybackSettingSchema.parse({ keepPlaying: true }).keepPlaying).toBe(true);
    expect(() => bookmarkListPlaybackSettingSchema.parse({ keepPlaying: 'yes' })).toThrow();
  });

  it('keepProgress は真偽値だけを受け、既定は true（残す）', () => {
    expect(bookmarkListPlaybackSettingSchema.parse({}).keepProgress).toBe(true);
    expect(bookmarkListPlaybackSettingSchema.parse({ keepProgress: false }).keepProgress).toBe(
      false
    );
    expect(() => bookmarkListPlaybackSettingSchema.parse({ keepProgress: 0 })).toThrow();
  });

  it('範囲の端（1 と 3600）と各 enum 値は受け付ける', () => {
    expect(bookmarkListPlaybackSettingSchema.parse({ pointSeconds: 1 }).pointSeconds).toBe(1);
    expect(bookmarkListPlaybackSettingSchema.parse({ pageSeconds: 3600 }).pageSeconds).toBe(3600);
    expect(bookmarkListPlaybackSettingSchema.parse({ point: 'seconds' }).point).toBe('seconds');
    expect(bookmarkListPlaybackSettingSchema.parse({ page: 'seconds' }).page).toBe('seconds');
  });

  it.each([0, 3601, -1, 7.5])('秒数=%s は拒否する', (n) => {
    expect(() => bookmarkListPlaybackSettingSchema.parse({ pointSeconds: n })).toThrow();
    expect(() => bookmarkListPlaybackSettingSchema.parse({ pageSeconds: n })).toThrow();
  });

  it('enum の不正値（page に file-end を含む）・余計なキーは拒否する', () => {
    expect(() => bookmarkListPlaybackSettingSchema.parse({ point: 'auto' })).toThrow();
    expect(() => bookmarkListPlaybackSettingSchema.parse({ page: 'file-end' })).toThrow();
    expect(() => bookmarkListPlaybackSettingSchema.parse({ extra: 1 })).toThrow();
    expect(() => bookmarkListPlaybackSettingSchema.parse(null)).toThrow();
  });
});
