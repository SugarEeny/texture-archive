// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import {
  readUserHomeSetting,
  readUserNewBadgeSetting,
  readUserBookmarkListPlaybackSetting,
  readUserSettings,
  readUserStatsSettings,
  readUserViewerSettings,
  readUserViews,
  writeUserSetting
} from './store';
import { defaultUserSettings, USER_SETTING_KEYS } from './schema';
import { ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';

// user を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../../prisma/test42.db');
const db = createDb(`file:${testDbPath}`);

const OTHER = 'settings-other-user';

const clean = async () => {
  await db.userSetting.deleteMany();
  await db.user.deleteMany();
};

beforeEach(async () => {
  await clean();
  await ensureTestUser(db);
  await ensureTestUser(db, OTHER);
});

afterEach(clean);

describe('readUserSettings', () => {
  it('未保存のユーザーには既定値を返す', async () => {
    const s = await readUserSettings(db, TEST_USER_ID);
    expect(s.viewer).toEqual(defaultUserSettings.viewer);
    expect(s.views).toEqual([]);
    expect(s.stats).toEqual(defaultUserSettings.stats);
    expect(s.home).toEqual(defaultUserSettings.home);
  });

  // 記録は既定で ON（統計は入れた日からしか貯まらないため）
  it('統計の記録は既定で ON', () => {
    expect(defaultUserSettings.stats).toEqual({ recordViewSessions: true, recordTransfer: true });
  });

  // 壊れた JSON で API を落とさない（appSettings の recover と同じ方針）
  it('不正な JSON は既定値へフォールバックする', async () => {
    await db.userSetting.create({
      data: { userId: TEST_USER_ID, key: 'viewer', value: '{ broken' }
    });
    const s = await readUserSettings(db, TEST_USER_ID);
    expect(s.viewer).toEqual(defaultUserSettings.viewer);
  });

  it('スキーマ不一致も既定値へフォールバックする', async () => {
    await db.userSetting.create({
      data: { userId: TEST_USER_ID, key: 'viewer', value: JSON.stringify({ manga: 'invalid' }) }
    });
    const s = await readUserSettings(db, TEST_USER_ID);
    expect(s.viewer).toEqual(defaultUserSettings.viewer);
  });

  // imageCommon を追加する前に保存された行が読めなくなると、既存ユーザーの
  // ビューア設定が丸ごと既定へ戻る（.strict() は欠損キーではなく未知キーを弾く、を凍結する）
  it('imageCommon を持たない保存済みの行は、他の設定を保ったまま既定で補完される', async () => {
    const legacy = structuredClone(defaultUserSettings.viewer) as Record<string, unknown>;
    delete legacy.imageCommon;
    legacy.manga = {
      pc: { direction: 'ltr', layout: 'single', imageGap: 12, pageMode: 'paged' },
      sp: { direction: 'ltr', layout: 'single', imageGap: 12, pageMode: 'paged' }
    };
    await db.userSetting.create({
      data: { userId: TEST_USER_ID, key: 'viewer', value: JSON.stringify(legacy) }
    });

    const s = await readUserSettings(db, TEST_USER_ID);
    expect(s.viewer.imageCommon).toEqual({
      interpolation: 'auto',
      interpolationRules: [],
      fitUpscale: false
    });
    // 既存の設定が既定へ巻き戻っていないこと（= 補完であってフォールバックではない）
    expect(s.viewer.manga.pc.imageGap).toBe(12);
  });
});

describe('writeUserSetting', () => {
  it('保存した値が読み出せる', async () => {
    const viewer = structuredClone(defaultUserSettings.viewer);
    viewer.manga.pc.direction = 'ltr';
    viewer.manga.pc.imageGap = 12;

    await writeUserSetting(db, TEST_USER_ID, 'viewer', viewer);
    const saved = await readUserViewerSettings(db, TEST_USER_ID);
    expect(saved.manga.pc.direction).toBe('ltr');
    expect(saved.manga.pc.imageGap).toBe(12);
  });

  it('同じ key は上書きされる（行が増えない）', async () => {
    const viewer = structuredClone(defaultUserSettings.viewer);
    await writeUserSetting(db, TEST_USER_ID, 'viewer', viewer);
    viewer.manga.pc.imageGap = 5;
    await writeUserSetting(db, TEST_USER_ID, 'viewer', viewer);

    expect(await db.userSetting.count({ where: { userId: TEST_USER_ID, key: 'viewer' } })).toBe(1);
    expect((await readUserViewerSettings(db, TEST_USER_ID)).manga.pc.imageGap).toBe(5);
  });

  it('不正な値は例外になる（ルート側で 400 になる）', async () => {
    await expect(writeUserSetting(db, TEST_USER_ID, 'viewer', { manga: 'x' })).rejects.toThrow();
  });

  // 方式Aの核心。ユーザーごとに独立していること
  it('ユーザーごとに独立している', async () => {
    const mine = structuredClone(defaultUserSettings.viewer);
    mine.manga.pc.imageGap = 1;
    const theirs = structuredClone(defaultUserSettings.viewer);
    theirs.manga.pc.imageGap = 40;

    await writeUserSetting(db, TEST_USER_ID, 'viewer', mine);
    await writeUserSetting(db, OTHER, 'viewer', theirs);

    expect((await readUserViewerSettings(db, TEST_USER_ID)).manga.pc.imageGap).toBe(1);
    expect((await readUserViewerSettings(db, OTHER)).manga.pc.imageGap).toBe(40);
  });

  it('カスタムビューも保存・読み出しできる', async () => {
    const views = [
      {
        id: 'v1',
        name: '未読の漫画',
        icon: 'list-filter',
        query: 'ct=manga',
        view: (await readUserSettings(db, TEST_USER_ID)) && {
          viewMode: 'card' as const,
          mode: 'columns' as const,
          columns: { sp: 1, tb: 2, pc: 3 },
          width: { basis: 'min' as const, px: 280 },
          thumbnailFit: 'cover' as const,
          thumbnailPosition: 'top' as const,
          tile: {
            mode: 'columns' as const,
            columns: { sp: 3, tb: 4, pc: 6 },
            width: { basis: 'min' as const, px: 160 },
            gapPx: 8,
            radius: 'md' as const,
            showTitle: true,
            showBadge: true
          }
        }
      }
    ];
    await writeUserSetting(db, TEST_USER_ID, 'views', views);
    const saved = await readUserViews(db, TEST_USER_ID);
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe('未読の漫画');
  });

  // ユーザー削除で設定も消える（onDelete: Cascade）
  it('ユーザーを削除すると設定も消える', async () => {
    await writeUserSetting(db, OTHER, 'views', []);
    expect(await db.userSetting.count({ where: { userId: OTHER } })).toBe(1);

    await db.user.delete({ where: { id: OTHER } });
    expect(await db.userSetting.count({ where: { userId: OTHER } })).toBe(0);
  });
});

describe('writeUserSetting: key ごとの検証スキーマ', () => {
  /**
   * store.ts は以前 `key === 'viewer' ? viewerSchema : viewsSchema` の二分岐だった。
   * その形のまま 'stats' を足すと、stats の値が views（配列）スキーマで parse され
   * **必ず 400 になる**（else 側に落ちるため）。key → スキーマの Record 引きに置き換え、
   * key を足したら Record にも足さないと型で落ちるようにしてある。
   */
  it('stats の値は stats スキーマで検証される（views スキーマに落ちない）', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'stats', {
      recordViewSessions: false,
      recordTransfer: true
    });
    const saved = await readUserStatsSettings(db, TEST_USER_ID);
    expect(saved).toEqual({ recordViewSessions: false, recordTransfer: true });
  });

  it('全 key が固有のスキーマで通る（どれか1つでも別スキーマに落ちれば失敗する）', async () => {
    const valid: Record<(typeof USER_SETTING_KEYS)[number], unknown> = {
      viewer: defaultUserSettings.viewer,
      views: [],
      stats: defaultUserSettings.stats,
      home: defaultUserSettings.home,
      newBadge: defaultUserSettings.newBadge,
      bookmarkListPlayback: defaultUserSettings.bookmarkListPlayback,
      sharedVisibility: defaultUserSettings.sharedVisibility,
      tagOrder: defaultUserSettings.tagOrder
    };
    for (const key of USER_SETTING_KEYS) {
      await expect(writeUserSetting(db, TEST_USER_ID, key, valid[key])).resolves.toBeUndefined();
    }
  });

  it('stats の不正値は例外になる（ルート側で 400 になる）', async () => {
    await expect(
      writeUserSetting(db, TEST_USER_ID, 'stats', { recordViewSessions: 'yes' })
    ).rejects.toThrow();
    // .strict() なので未知キーも弾く
    await expect(
      writeUserSetting(db, TEST_USER_ID, 'stats', { ...defaultUserSettings.stats, extra: 1 })
    ).rejects.toThrow();
  });

  it('stats は省略値を既定で補完する', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'stats', { recordTransfer: false });
    const saved = await readUserStatsSettings(db, TEST_USER_ID);
    expect(saved).toEqual({ recordViewSessions: true, recordTransfer: false });
  });
});

describe('readUserHomeSetting', () => {
  it('未保存なら既定（すべての作品）を返す', async () => {
    expect(await readUserHomeSetting(db, TEST_USER_ID)).toEqual({ kind: 'contents' });
  });

  it('保存した行き先を返す', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'home', { kind: 'dashboard', dashboardId: 'dash-1' });
    expect(await readUserHomeSetting(db, TEST_USER_ID)).toEqual({
      kind: 'dashboard',
      dashboardId: 'dash-1'
    });
  });

  // 入口の設定なので、壊れていても必ず既定へ倒す（読み込めずに / が死ぬと何もできなくなる）
  it('壊れた値は既定へフォールバックする', async () => {
    await db.userSetting.create({ data: { userId: TEST_USER_ID, key: 'home', value: '{ broken' } });
    expect(await readUserHomeSetting(db, TEST_USER_ID)).toEqual({ kind: 'contents' });
  });

  it('未知の kind も既定へフォールバックする', async () => {
    await db.userSetting.create({
      data: { userId: TEST_USER_ID, key: 'home', value: JSON.stringify({ kind: 'stats' }) }
    });
    expect(await readUserHomeSetting(db, TEST_USER_ID)).toEqual({ kind: 'contents' });
  });

  it('ユーザーごとに独立している', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'home', { kind: 'contents' });
    await writeUserSetting(db, OTHER, 'home', { kind: 'dashboard', dashboardId: 'theirs' });
    expect(await readUserHomeSetting(db, TEST_USER_ID)).toEqual({ kind: 'contents' });
    expect(await readUserHomeSetting(db, OTHER)).toEqual({
      kind: 'dashboard',
      dashboardId: 'theirs'
    });
  });
});

describe('readUserStatsSettings', () => {
  it('未保存なら既定値を返す', async () => {
    expect(await readUserStatsSettings(db, TEST_USER_ID)).toEqual(defaultUserSettings.stats);
  });

  it('壊れた値は既定値へフォールバックする', async () => {
    await db.userSetting.create({
      data: { userId: TEST_USER_ID, key: 'stats', value: '{ broken' }
    });
    expect(await readUserStatsSettings(db, TEST_USER_ID)).toEqual(defaultUserSettings.stats);
  });

  it('ユーザーごとに独立している', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'stats', { recordViewSessions: false });
    await writeUserSetting(db, OTHER, 'stats', { recordViewSessions: true });
    expect((await readUserStatsSettings(db, TEST_USER_ID)).recordViewSessions).toBe(false);
    expect((await readUserStatsSettings(db, OTHER)).recordViewSessions).toBe(true);
  });
});

describe('readUserNewBadgeSetting', () => {
  const DEFAULT = { enabled: true, days: 7, basis: 'created', hideOpened: true };

  it('未保存なら既定を返す', async () => {
    expect(await readUserNewBadgeSetting(db, TEST_USER_ID)).toEqual(DEFAULT);
  });

  it('保存した値を返す', async () => {
    const value = { enabled: false, days: 30, basis: 'release', hideOpened: false };
    await writeUserSetting(db, TEST_USER_ID, 'newBadge', value);
    expect(await readUserNewBadgeSetting(db, TEST_USER_ID)).toEqual(value);
  });

  it('壊れた JSON・スキーマ不一致は既定へ倒す', async () => {
    await db.userSetting.create({
      data: { userId: TEST_USER_ID, key: 'newBadge', value: '{ broken' }
    });
    expect(await readUserNewBadgeSetting(db, TEST_USER_ID)).toEqual(DEFAULT);
    await db.userSetting.update({
      where: { userId_key: { userId: TEST_USER_ID, key: 'newBadge' } },
      data: { value: JSON.stringify({ days: 999 }) }
    });
    expect(await readUserNewBadgeSetting(db, TEST_USER_ID)).toEqual(DEFAULT);
  });

  it('範囲外の値は書き込みで拒否される', async () => {
    await expect(writeUserSetting(db, TEST_USER_ID, 'newBadge', { days: 0 })).rejects.toThrow();
  });

  it('他ユーザーの設定とは混ざらない', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'newBadge', { days: 3 });
    await writeUserSetting(db, OTHER, 'newBadge', { days: 90 });
    expect((await readUserNewBadgeSetting(db, TEST_USER_ID)).days).toBe(3);
    expect((await readUserNewBadgeSetting(db, OTHER)).days).toBe(90);
  });
});

describe('readUserBookmarkListPlaybackSetting', () => {
  const DEFAULT = {
    point: 'manual',
    pointSeconds: 10,
    page: 'manual',
    pageSeconds: 10,
    keepPlaying: false,
    keepProgress: true
  };

  it('未保存なら既定を返す', async () => {
    expect(await readUserBookmarkListPlaybackSetting(db, TEST_USER_ID)).toEqual(DEFAULT);
  });

  it('保存した値を返す', async () => {
    const value = {
      point: 'file-end',
      pointSeconds: 30,
      page: 'seconds',
      pageSeconds: 5,
      keepPlaying: true,
      keepProgress: false
    };
    await writeUserSetting(db, TEST_USER_ID, 'bookmarkListPlayback', value);
    expect(await readUserBookmarkListPlaybackSetting(db, TEST_USER_ID)).toEqual(value);
  });

  it('壊れた JSON・スキーマ不一致は既定へ倒す', async () => {
    await db.userSetting.create({
      data: { userId: TEST_USER_ID, key: 'bookmarkListPlayback', value: '{ broken' }
    });
    expect(await readUserBookmarkListPlaybackSetting(db, TEST_USER_ID)).toEqual(DEFAULT);
    await db.userSetting.update({
      where: { userId_key: { userId: TEST_USER_ID, key: 'bookmarkListPlayback' } },
      data: { value: JSON.stringify({ pointSeconds: 99999 }) }
    });
    expect(await readUserBookmarkListPlaybackSetting(db, TEST_USER_ID)).toEqual(DEFAULT);
  });

  it('範囲外の値は書き込みで拒否される', async () => {
    await expect(
      writeUserSetting(db, TEST_USER_ID, 'bookmarkListPlayback', { pageSeconds: 0 })
    ).rejects.toThrow();
  });

  it('他ユーザーの設定とは混ざらない', async () => {
    await writeUserSetting(db, TEST_USER_ID, 'bookmarkListPlayback', { pointSeconds: 3 });
    await writeUserSetting(db, OTHER, 'bookmarkListPlayback', { pointSeconds: 90 });
    expect((await readUserBookmarkListPlaybackSetting(db, TEST_USER_ID)).pointSeconds).toBe(3);
    expect((await readUserBookmarkListPlaybackSetting(db, OTHER)).pointSeconds).toBe(90);
  });
});
