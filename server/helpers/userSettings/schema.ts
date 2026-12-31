import { z } from 'zod';
import {
  viewerSettingsSchema,
  customViewSchema,
  type ViewerSettings,
  type CustomView
} from '../appSettings/schema';
import { defaultViewerSettings } from '../appSettings/defaults';

/**
 * ユーザー個人の設定。
 *
 * 検証は appSettings 側の zod スキーマ（viewerSettingsSchema / customViewSchema）を
 * そのまま再利用する。v1〜v14 で積み上げた形の資産を捨てないため、独自定義はしない。
 *
 * 保存先は UserSetting テーブルで、key ごとに JSON 文字列を持つ。
 */
export const USER_SETTING_KEYS = [
  'viewer',
  'views',
  'stats',
  'home',
  'newBadge',
  'bookmarkListPlayback',
  'sharedVisibility',
  'tagOrder'
] as const;
export type UserSettingKey = (typeof USER_SETTING_KEYS)[number];

export const userViewerSettingsSchema = viewerSettingsSchema;
export const userViewsSchema = z.array(customViewSchema);

/**
 * 統計の「記録するかどうか」だけを持つ個人設定。
 *
 * 集計の意味を決める側（日の境界・読了閾値・アイドル上限）は
 * appSettings の statsSettingsSchema（サーバー全体・admin のみ変更可）にある。
 * 個人ごとに変えられるのは自分の記録を残すか否かに限る。
 */
export const userStatsSettingsSchema = z
  .object({
    /** 閲覧セッション（ViewSession）を記録するか */
    recordViewSessions: z.boolean().default(true),
    /** 自分の通信量（TransferHourly）を記録するか */
    recordTransfer: z.boolean().default(true)
  })
  .strict();

export type UserStatsSettings = z.infer<typeof userStatsSettingsSchema>;

/**
 * `/`（アプリの入口）を開いたときの行き先。
 *
 * - `first-dashboard` — 自分の先頭ダッシュボード。**特定の1枚に固定しない**ので、
 *   並び替えても削除しても行き止まりにならない
 * - `dashboard` — ユーザーが選んだ1枚
 * - `contents`（既定）— すべての作品
 *
 * **存在チェックはここでも読み出し時にも行わない**。`dashboardId` が指す盤は
 * 設定後に削除・非公開化され得るうえ、GET のたびに DB を引くと入口が重くなる。
 * 代わりに**フロントの解決時にフォールバックする**（`src/utils/homeTarget.ts` の
 * `resolveHomePath`: 手元の一覧に無ければ先頭のダッシュボードへ、それも無ければ
 * `/dashboard` の空状態へ倒す）。ここは「保存できる形」だけを保証する。
 */
export const homeSettingSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('first-dashboard') }).strict(),
  z.object({ kind: z.literal('dashboard'), dashboardId: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('contents') }).strict()
]);

export type HomeSetting = z.infer<typeof homeSettingSchema>;

/**
 * 新着バッジの個人設定。フロントの `NewBadgeCriteria`（src/utils/newBadge.ts）と同じ形。
 *
 * - `days` — 新着とみなす日数（1〜365）
 * - `basis` — 起点: `created`（登録日）/ `release`（作品の世に出た日）
 * - `hideOpened` — 自分が開いた（進捗のある）作品からは外すか
 *
 * 各キーに `.default()` を付けてあるので、将来キーを足しても保存済みの値は読める
 * （バージョンは上げない）。
 */
export const newBadgeSettingSchema = z
  .object({
    enabled: z.boolean().default(true),
    days: z.number().int().min(1).max(365).default(7),
    basis: z.enum(['created', 'release']).default('created'),
    hideOpened: z.boolean().default(true)
  })
  .strict();

export type NewBadgeSetting = z.infer<typeof newBadgeSettingSchema>;

/**
 * ブックマークリストの連続再生の個人設定。
 *
 * - `point` — 動画・音声の「点」のブックマークで次へ進める契機:
 *   `manual`（人が次へを押す）/ `file-end`（ファイルの終わりまで流す）/ `seconds`（`pointSeconds` 秒後）
 * - `page` — 画像のページ・小説で次へ進める契機: `manual` / `seconds`（`pageSeconds` 秒後）
 * - `keepPlaying` — 別の種類へ移っても・最後の項目の終わりでも動画・音声を止めずに流し続ける
 * - `keepProgress` — 連続再生中も視聴位置（進捗）を保存する（false で保存しない。統計の視聴記録は残る）
 *
 * 区間・曲単体のブックマークは設定に関係なく終わりで次へ進む。
 * 各キーに `.default()` を付けてあるので、将来キーを足しても保存済みの値は読める。
 */
export const bookmarkListPlaybackSettingSchema = z
  .object({
    point: z.enum(['manual', 'file-end', 'seconds']).default('manual'),
    pointSeconds: z.number().int().min(1).max(3600).default(10),
    page: z.enum(['manual', 'seconds']).default('manual'),
    pageSeconds: z.number().int().min(1).max(3600).default(10),
    keepPlaying: z.boolean().default(false),
    keepProgress: z.boolean().default(true)
  })
  .strict();

export type BookmarkListPlaybackSetting = z.infer<typeof bookmarkListPlaybackSettingSchema>;

/**
 * 他のユーザーの共有を一覧に出すかの個人設定。欄ごとに `.default(true)` を付けてあるので、
 * 欄（プレイリスト等）を足しても保存済みの値は読める（版は上げない）。
 */
export const sharedVisibilitySettingSchema = z
  .object({
    bookmarkLists: z.boolean().default(true),
    contentLists: z.boolean().default(true),
    playlists: z.boolean().default(true),
    dashboards: z.boolean().default(true)
  })
  .strict();

export type SharedVisibilitySetting = z.infer<typeof sharedVisibilitySettingSchema>;

/**
 * タグの候補（作品の追加・編集のタグ欄、絞り込みのタグ欄など）を並べる順。
 *
 * - `usage`（既定）— 使用件数の多い順
 * - `name` — 名前順
 * - `newest` — 新しく登録した順
 */
export const tagOrderSettingSchema = z
  .object({ order: z.enum(['usage', 'name', 'newest']).default('usage') })
  .strict();

export type TagOrderSetting = z.infer<typeof tagOrderSettingSchema>;

export interface UserSettings {
  viewer: ViewerSettings;
  views: CustomView[];
  stats: UserStatsSettings;
  home: HomeSetting;
  newBadge: NewBadgeSetting;
  bookmarkListPlayback: BookmarkListPlaybackSetting;
  sharedVisibility: SharedVisibilitySetting;
  tagOrder: TagOrderSetting;
}

/** 未保存のユーザーに返す既定値。appSettings の既定と同じ見た目にする */
export const defaultUserSettings: UserSettings = {
  viewer: defaultViewerSettings,
  views: [],
  // 記録は既定で ON。統計は入れた日からしか貯まらないため、既定 OFF だと
  // 「設定を知らないユーザーの分が永久に空」になる
  stats: { recordViewSessions: true, recordTransfer: true },
  // 使い始めは作品を足す所から始まるので、空のダッシュボードではなく一覧を開く
  home: { kind: 'contents' },
  newBadge: { enabled: true, days: 7, basis: 'created', hideOpened: true },
  bookmarkListPlayback: {
    point: 'manual',
    pointSeconds: 10,
    page: 'manual',
    pageSeconds: 10,
    keepPlaying: false,
    keepProgress: true
  },
  sharedVisibility: { bookmarkLists: true, contentLists: true, playlists: true, dashboards: true },
  tagOrder: { order: 'usage' }
};
