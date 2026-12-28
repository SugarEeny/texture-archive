// `/` の行き先の型は server 側の zod スキーマを唯一の正とし、type-only で再 export する
// （src/types/customView.ts / dashboard.ts と同じ取り決め）。
export type { HomeSetting } from '../../server/helpers/userSettings/schema';
