// 他のユーザーの共有を表示するかの個人設定の型は server 側の zod スキーマを唯一の正とし、
// type-only で再 export する（bookmarkListPlaybackSetting.ts と同じ取り決め）。
export type { SharedVisibilitySetting } from '../../server/helpers/userSettings/schema';
