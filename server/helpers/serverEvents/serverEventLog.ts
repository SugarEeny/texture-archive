import { randomBytes } from 'node:crypto';
import { SERVER_EVENT_NAMES, type ServerEventName } from './serverEventTypes.js';

/**
 * 合図の履歴（環バッファ）。再接続した購読者へ「切れていた間の変化」を返すための記録。
 *
 * id = `<起動ID>.<連番>`。起動 ID はプロセス起動ごとのランダム、連番は全種類共通で flush ごとに +1。
 * - 起動 ID が違う（サーバー再起動）・形が不正 → 変化なし（再起動では帯を出さない）
 * - 環から消えた（古すぎる）→ 全名前を [null]（変化があったのは確実なので安全側）
 */

const RING_SIZE = 256;
/** 名前ごとにまとめる発信元の上限。超えたら null（他人あり）を 1 つ入れて追加をやめる（hub と同じ） */
const MAX_ORIGINS = 16;

interface LogEntry {
  seq: number;
  name: ServerEventName;
  origins: (string | null)[];
}

export interface ServerEventLog {
  /** 1 件記録して、その id を返す */
  record(name: ServerEventName, origins: (string | null)[]): string;
  currentId(): string;
  /** lastEventId より後に変わった名前と、その発信元 */
  changesSince(lastEventId: string): Map<ServerEventName, (string | null)[]>;
}

export function createServerEventLog(): ServerEventLog {
  const bootId = randomBytes(6).toString('hex');
  const ring: LogEntry[] = [];
  let seq = 0;
  const idOf = (n: number): string => `${bootId}.${n}`;

  return {
    record(name, origins) {
      seq += 1;
      ring.push({ seq, name, origins: [...origins] });
      if (ring.length > RING_SIZE) ring.shift();
      return idOf(seq);
    },
    currentId: () => idOf(seq),
    changesSince(lastEventId) {
      const result = new Map<ServerEventName, (string | null)[]>();
      const match = /^([a-z0-9]+)\.(\d+)$/.exec(lastEventId);
      if (!match || match[1] !== bootId) return result;
      const last = Number(match[2]);
      if (!Number.isSafeInteger(last) || last >= seq) return result;

      if (ring.length === 0 || ring[0].seq > last + 1) {
        for (const name of SERVER_EVENT_NAMES) result.set(name, [null]);
        return result;
      }
      for (const entry of ring) {
        if (entry.seq <= last) continue;
        let merged = result.get(entry.name);
        if (!merged) result.set(entry.name, (merged = []));
        for (const origin of entry.origins) {
          if (merged.includes(origin)) continue;
          if (merged.length >= MAX_ORIGINS) {
            if (!merged.includes(null)) merged.push(null);
          } else {
            merged.push(origin);
          }
        }
      }
      return result;
    }
  };
}
