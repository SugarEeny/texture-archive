// 新着バッジの個人設定の型は server 側の zod スキーマを唯一の正とし、type-only で再 export する
// （homeSetting.ts と同じ取り決め）。
export type { NewBadgeSetting } from '../../server/helpers/userSettings/schema';
