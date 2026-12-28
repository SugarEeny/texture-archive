import { Router, type Request } from 'express';
import {
  canReceiveServerEvent,
  SERVER_EVENT_RETRY_MS,
  SERVER_HELLO_EVENT,
  type ServerEventName,
  type ServerEventPayload
} from '../helpers/serverEvents/serverEventTypes';
import type { ServerEventHub } from '../helpers/serverEvents/serverEventHub';

/**
 * SSE（GET /api/events）。「何かが変わった」合図だけを流し、データは載せない。
 * 受け手が自分の権限で取り直す。ログイン中の全員が接続でき、合図ごとの受け手（SERVER_EVENT_AUDIENCE）で絞る
 * （admin 宛ての合図は管理者の接続にだけ。再接続の再送も同じ）。認証は index.ts の requireAuth が済ませる。
 */

interface Options {
  hub: ServerEventHub;
  /** コメント行 `: ping` を流す間隔。プロキシや OS の無通信切断を避ける */
  heartbeatMs?: number;
  /** 1 接続の最長寿命。超えたら end し、EventSource が再接続する（古い接続の溜まりを防ぐ） */
  maxLifetimeMs?: number;
}

/** Last-Event-ID ヘッダー優先、無ければクエリ ?lastEventId=（EventSource は再接続時にヘッダーを付ける） */
function readLastEventId(req: Request): string | null {
  const header = req.get('Last-Event-ID');
  if (header) return header;
  const query = req.query.lastEventId;
  return typeof query === 'string' && query ? query : null;
}

export function createServerEventsRouter({
  hub,
  heartbeatMs = 25_000,
  maxLifetimeMs = 30 * 60 * 1000
}: Options): Router {
  const router = Router();

  router.get('/events', (req, res) => {
    if (!req.user) {
      res.status(401).json({ error: '認証が必要です' });
      return;
    }
    const isAdmin = req.user.role === 'admin';
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    let closed = false;
    const write = (chunk: string): void => {
      if (closed) return;
      res.write(chunk);
    };
    write(`retry: ${SERVER_EVENT_RETRY_MS}\n: connected\n\n`);

    // 以降は同期で進める（hello・再送・購読の間に flush が割り込まず、取りこぼしも二重送りも出ない）
    const currentId = hub.currentId();
    write(`event: ${SERVER_HELLO_EVENT}\nid: ${currentId}\ndata: {}\n\n`);
    // 再接続なら、切れていた間の変化を名前ごとに 1 回ずつ送る。初回（id 無し）は再送しない
    const lastEventId = readLastEventId(req);
    if (lastEventId) {
      for (const [name, origins] of hub.changesSince(lastEventId)) {
        if (!canReceiveServerEvent(name, isAdmin)) continue;
        write(`event: ${name}\nid: ${currentId}\ndata: ${JSON.stringify({ origins })}\n\n`);
      }
    }

    const unsubscribe = hub.subscribe({
      isAdmin,
      send(name: ServerEventName, payload: ServerEventPayload, id: string) {
        write(`event: ${name}\nid: ${id}\ndata: ${JSON.stringify(payload)}\n\n`);
      },
      close() {
        res.end();
      }
    });
    const heartbeat = setInterval(() => write(': ping\n\n'), heartbeatMs);
    const lifetime = setTimeout(() => res.end(), maxLifetimeMs);

    // 後片付けは 1 回だけ。close は正常終了（end）でも切断でも飛ぶ
    res.on('close', () => {
      if (closed) return;
      closed = true;
      unsubscribe();
      clearInterval(heartbeat);
      clearTimeout(lifetime);
    });
    req.on('error', () => res.end());
  });

  return router;
}
