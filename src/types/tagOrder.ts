// タグの候補の並び順の型は server 側の zod スキーマを唯一の正とし、type-only で再 export する
// （newBadgeSetting.ts と同じ取り決め）。
import type { TagOrderSetting } from '../../server/helpers/userSettings/schema';

export type { TagOrderSetting };
export type TagOrder = TagOrderSetting['order'];
