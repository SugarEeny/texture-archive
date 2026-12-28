/**
 * SSE（GET /api/events）で配る合図の名前と中身。サーバーとクライアントの唯一の正
 * （クライアントは src/types/serverEvents.ts から type-only で再 export する）。
 *
 * 合図は「変わった」ことだけを伝え、データは載せない。受け手が自分の権限で取り直す。
 */
export const SERVER_EVENT_NAMES = ['inbox', 'bookmarkLists'] as const;

export type ServerEventName = (typeof SERVER_EVENT_NAMES)[number];

/** 合図の受け手。admin = 管理者の接続だけ / all = ログイン中の全員 */
export type ServerEventAudience = 'admin' | 'all';

/** 合図ごとの受け手の唯一の正。配信（hub）と再接続の再送（router）が同じ表で絞る */
export const SERVER_EVENT_AUDIENCE: Record<ServerEventName, ServerEventAudience> = {
  inbox: 'admin',
  bookmarkLists: 'all'
};

/** この合図を受け取ってよい接続か */
export function canReceiveServerEvent(name: ServerEventName, isAdmin: boolean): boolean {
  return SERVER_EVENT_AUDIENCE[name] === 'all' || isAdmin;
}

/**
 * 合図の data 行（JSON）。SSE は data 行の無いイベントをブラウザが配らないので、必ず何か送る。
 * origins = 束ねの間に書き込んだ発信元（X-Client-Id）の集合。null は発信元不明（他人扱い）
 */
export interface ServerEventPayload {
  origins: (string | null)[];
}

/** 発信元のタブを示すリクエストヘッダー */
export const CLIENT_ID_HEADER = 'X-Client-Id';

/** クライアント ID（UUID 形式）の検証 */
export const CLIENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** EventSource の自動再接続の待ち時間（SSE の retry 行） */
export const SERVER_EVENT_RETRY_MS = 5000;

/** 接続直後に 1 回送る合図の名前。data は `{}`、id 行に今の最新 id を載せる（再接続の基準点） */
export const SERVER_HELLO_EVENT = 'hello';
