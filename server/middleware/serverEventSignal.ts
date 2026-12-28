import type { RequestHandler } from 'express';
import { parseClientId } from '../helpers/serverEvents/clientId.js';
import { CLIENT_ID_HEADER } from '../helpers/serverEvents/serverEventTypes.js';
import { serverEventFor } from '../helpers/serverEvents/serverEventRules.js';
import type { ServerEventHub } from '../helpers/serverEvents/serverEventHub.js';

/**
 * 書き込みが成功（2xx）したら、規則表に従って SSE の合図を出す。
 * 発信元は X-Client-Id（不正は null で 400 にしない）。API キー経由は常に null（他人扱い）。
 * 判定に使う method / path は**入場時に控える**（finish 時の req.path は '/api' 付きに戻っている。
 * transferMeter.ts と同じ理由）。close は使わない（中断でも発火するため）。
 */
export function createServerEventSignal(hub: Pick<ServerEventHub, 'publish'>): RequestHandler {
  return (req, res, next) => {
    const name = serverEventFor(req.method, req.path);
    if (name) {
      const origin = req.apiKey ? null : parseClientId(req.get(CLIENT_ID_HEADER));
      res.once('finish', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) hub.publish(name, origin);
      });
    }
    next();
  };
}
