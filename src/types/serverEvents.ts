// SSE（GET /api/events）の合図の型は server 側を唯一の正とし、再 export する
// （src/types/playlist.ts / dashboard.ts と同じ取り決め）。
// 手で写すと片方だけ名前を増やしても typecheck が通り、実機で合図が届かなくなる。
export type {
  ServerEventName,
  ServerEventPayload
} from '../../server/helpers/serverEvents/serverEventTypes';
export {
  CLIENT_ID_HEADER,
  CLIENT_ID_PATTERN,
  SERVER_EVENT_NAMES,
  SERVER_EVENT_RETRY_MS,
  SERVER_HELLO_EVENT
} from '../../server/helpers/serverEvents/serverEventTypes';
