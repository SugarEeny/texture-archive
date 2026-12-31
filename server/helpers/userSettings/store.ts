import type { PrismaClient } from '../prismaClient';
import { logger } from '../logger';
import {
  userViewerSettingsSchema,
  userViewsSchema,
  userStatsSettingsSchema,
  homeSettingSchema,
  newBadgeSettingSchema,
  bookmarkListPlaybackSettingSchema,
  sharedVisibilitySettingSchema,
  tagOrderSettingSchema,
  defaultUserSettings,
  type UserSettings,
  type UserSettingKey,
  type UserStatsSettings,
  type HomeSetting,
  type NewBadgeSetting,
  type BookmarkListPlaybackSetting,
  type SharedVisibilitySetting,
  type TagOrderSetting
} from './schema';
import type { ViewerSettings, CustomView } from '../appSettings/schema';

const MOD = 'userSettings';

/**
 * key → 検証スキーマ。**三項の二分岐にしない**。
 *
 * 以前は `key === 'viewer' ? viewerSchema : viewsSchema` だったため、key を1つ足すと
 * その値が views（配列）スキーマで parse され、ルートが必ず 400 を返す罠になっていた。
 * `satisfies Record<UserSettingKey, ...>` で、key を足してここに書き忘れたら型で落ちる。
 */
const SCHEMA_BY_KEY = {
  viewer: userViewerSettingsSchema,
  views: userViewsSchema,
  stats: userStatsSettingsSchema,
  home: homeSettingSchema,
  newBadge: newBadgeSettingSchema,
  bookmarkListPlayback: bookmarkListPlaybackSettingSchema,
  sharedVisibility: sharedVisibilitySettingSchema,
  tagOrder: tagOrderSettingSchema
} as const satisfies Record<UserSettingKey, { parse: (v: unknown) => unknown }>;

/**
 * UserSetting テーブルの読み書き。
 *
 * 値は JSON 文字列で持ち、読み出し時に zod で検証する。壊れた JSON や
 * スキーマ不一致は「既定値へフォールバック」とし、例外で API を落とさない
 * （appSettings の store.ts が .bak 退避 + 既定復帰するのと同じ方針）。
 */

function parseOr<T>(raw: string | undefined, schema: { parse: (v: unknown) => T }, fallback: T): T {
  if (raw === undefined) return fallback;
  try {
    return schema.parse(JSON.parse(raw));
  } catch (e) {
    logger.warn(MOD, 'invalid_user_setting_fallback_to_default', { error: String(e) });
    return fallback;
  }
}

export async function readUserSettings(db: PrismaClient, userId: string): Promise<UserSettings> {
  const rows = await db.userSetting.findMany({ where: { userId } });
  const byKey = new Map(rows.map((r) => [r.key, r.value]));

  return {
    viewer: parseOr(byKey.get('viewer'), userViewerSettingsSchema, defaultUserSettings.viewer),
    views: parseOr(byKey.get('views'), userViewsSchema, defaultUserSettings.views),
    stats: parseOr(byKey.get('stats'), userStatsSettingsSchema, defaultUserSettings.stats),
    home: parseOr(byKey.get('home'), homeSettingSchema, defaultUserSettings.home),
    newBadge: parseOr(byKey.get('newBadge'), newBadgeSettingSchema, defaultUserSettings.newBadge),
    bookmarkListPlayback: parseOr(
      byKey.get('bookmarkListPlayback'),
      bookmarkListPlaybackSettingSchema,
      defaultUserSettings.bookmarkListPlayback
    ),
    sharedVisibility: parseOr(
      byKey.get('sharedVisibility'),
      sharedVisibilitySettingSchema,
      defaultUserSettings.sharedVisibility
    ),
    tagOrder: parseOr(byKey.get('tagOrder'), tagOrderSettingSchema, defaultUserSettings.tagOrder)
  };
}

export async function readUserViewerSettings(
  db: PrismaClient,
  userId: string
): Promise<ViewerSettings> {
  const row = await db.userSetting.findUnique({ where: { userId_key: { userId, key: 'viewer' } } });
  return parseOr(row?.value, userViewerSettingsSchema, defaultUserSettings.viewer);
}

export async function readUserViews(db: PrismaClient, userId: string): Promise<CustomView[]> {
  const row = await db.userSetting.findUnique({ where: { userId_key: { userId, key: 'views' } } });
  return parseOr(row?.value, userViewsSchema, defaultUserSettings.views);
}

export async function readUserStatsSettings(
  db: PrismaClient,
  userId: string
): Promise<UserStatsSettings> {
  const row = await db.userSetting.findUnique({ where: { userId_key: { userId, key: 'stats' } } });
  return parseOr(row?.value, userStatsSettingsSchema, defaultUserSettings.stats);
}

/**
 * `/` の行き先。**指定されたダッシュボードの存在は確かめない**
 * （盤は後から消えるうえ、入口の GET で毎回 DB を引きたくない）。
 * 消えていた場合のフォールバックはフロントの `resolveHomePath` が担う（schema.ts の JSDoc 参照）。
 */
export async function readUserHomeSetting(db: PrismaClient, userId: string): Promise<HomeSetting> {
  const row = await db.userSetting.findUnique({ where: { userId_key: { userId, key: 'home' } } });
  return parseOr(row?.value, homeSettingSchema, defaultUserSettings.home);
}

/** 新着バッジの個人設定。未保存・壊れた値は既定を返す */
export async function readUserNewBadgeSetting(
  db: PrismaClient,
  userId: string
): Promise<NewBadgeSetting> {
  const row = await db.userSetting.findUnique({
    where: { userId_key: { userId, key: 'newBadge' } }
  });
  return parseOr(row?.value, newBadgeSettingSchema, defaultUserSettings.newBadge);
}

/** ブックマークリストの連続再生の個人設定。未保存・壊れた値は既定を返す */
export async function readUserBookmarkListPlaybackSetting(
  db: PrismaClient,
  userId: string
): Promise<BookmarkListPlaybackSetting> {
  const row = await db.userSetting.findUnique({
    where: { userId_key: { userId, key: 'bookmarkListPlayback' } }
  });
  return parseOr(
    row?.value,
    bookmarkListPlaybackSettingSchema,
    defaultUserSettings.bookmarkListPlayback
  );
}

/** 他のユーザーの共有を表示するかの個人設定。未保存・壊れた値は既定（表示する）を返す */
export async function readUserSharedVisibilitySetting(
  db: PrismaClient,
  userId: string
): Promise<SharedVisibilitySetting> {
  const row = await db.userSetting.findUnique({
    where: { userId_key: { userId, key: 'sharedVisibility' } }
  });
  return parseOr(row?.value, sharedVisibilitySettingSchema, defaultUserSettings.sharedVisibility);
}

/** タグの候補の並び順の個人設定。未保存・壊れた値は既定を返す */
export async function readUserTagOrderSetting(
  db: PrismaClient,
  userId: string
): Promise<TagOrderSetting> {
  const row = await db.userSetting.findUnique({
    where: { userId_key: { userId, key: 'tagOrder' } }
  });
  return parseOr(row?.value, tagOrderSettingSchema, defaultUserSettings.tagOrder);
}

/** 検証してから保存する。不正値は例外（ルート側で 400 になる） */
export async function writeUserSetting(
  db: PrismaClient,
  userId: string,
  key: UserSettingKey,
  value: unknown
): Promise<void> {
  const validated = SCHEMA_BY_KEY[key].parse(value);
  const json = JSON.stringify(validated);

  await db.userSetting.upsert({
    where: { userId_key: { userId, key } },
    create: { userId, key, value: json },
    update: { value: json }
  });
}
