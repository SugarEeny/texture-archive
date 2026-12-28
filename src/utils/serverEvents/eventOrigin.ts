/**
 * 責務: 合図の発信元（origins）が自分のタブだけか判定する
 * 利用元: useInboxListStaleness
 * 注意: origins 無し（古い形 `{}`）・空・null 混在・他人ありは「他人の変更」として false。
 */
import type { ServerEventPayload } from '../../types/serverEvents';

export function isOwnOnlyEvent(payload: Partial<ServerEventPayload>, selfId: string): boolean {
  const { origins } = payload;
  return Array.isArray(origins) && origins.length > 0 && origins.every((o) => o === selfId);
}
