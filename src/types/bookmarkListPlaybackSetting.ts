// ブックマークリストの連続再生の個人設定の型は server 側の zod スキーマを唯一の正とし、
// type-only で再 export する（newBadgeSetting.ts と同じ取り決め）。
export type { BookmarkListPlaybackSetting } from '../../server/helpers/userSettings/schema';
