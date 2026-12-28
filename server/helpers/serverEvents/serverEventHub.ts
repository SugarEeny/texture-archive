import { logger } from '../logger.js';
import { createServerEventLog } from './serverEventLog.js';
import {
  canReceiveServerEvent,
  type ServerEventName,
  type ServerEventPayload
} from './serverEventTypes.js';

/** SSE の 1 接続ぶんの受け口 */
export interface ServerEventSubscriber {
  /** 接続したユーザーが管理者か。admin 宛ての合図はこれが true の接続にだけ送る */
  isAdmin: boolean;
  send(name: ServerEventName, payload: ServerEventPayload, id: string): void;
  close(): void;
}

export interface ServerEventHub {
  /** 購読して、解除関数を返す */
  subscribe(subscriber: ServerEventSubscriber): () => void;
  /** 「変わった」合図を出す。名前ごとに throttleMs で束ねる */
  publish(name: ServerEventName, origin?: string | null): void;
  /** 全購読者の close を呼び、購読を解除する（DB 復元の前に接続を畳む用） */
  closeAll(): void;
  subscriberCount(): number;
  /** 最後に配った合図の id（`<起動ID>.<連番>`）。接続直後の hello に載せる */
  currentId(): string;
  /** lastEventId より後に変わった名前と発信元（再接続時の再送用） */
  changesSince(
    lastEventId: string
  ): ReturnType<ReturnType<typeof createServerEventLog>['changesSince']>;
}

const MOD = 'serverEvents';

/** 束ねの間に覚える発信元の上限。超えたら null（他人あり）を 1 つ入れて追加をやめる */
const MAX_ORIGINS = 16;

/**
 * 通知役。名前ごとの trailing throttle：最初の publish から throttleMs 後に 1 回送る。
 * タイマーは publish で延ばさないので、書き込みが続いても throttleMs ごとには必ず届く。
 * 購読者が 0 でも束ねて履歴（log）に記録する：切断中の変化を再接続時に再送するため。
 */
export function createServerEventHub({
  throttleMs = 500
}: { throttleMs?: number } = {}): ServerEventHub {
  const subscribers = new Set<ServerEventSubscriber>();
  const log = createServerEventLog();
  const timers = new Map<ServerEventName, ReturnType<typeof setTimeout>>();

  const pending = new Map<ServerEventName, Set<string | null>>();

  function clearTimers(): void {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    pending.clear();
  }

  function flush(name: ServerEventName): void {
    timers.delete(name);
    const origins = [...(pending.get(name) ?? [])];
    pending.delete(name);
    const id = log.record(name, origins);
    for (const subscriber of [...subscribers]) {
      if (!canReceiveServerEvent(name, subscriber.isAdmin)) continue;
      try {
        subscriber.send(name, { origins }, id);
      } catch (err) {
        logger.warn(MOD, 'Failed to send an event to a subscriber', { name, err: String(err) });
      }
    }
  }

  return {
    subscribe(subscriber) {
      subscribers.add(subscriber);
      return () => {
        subscribers.delete(subscriber);
      };
    },
    publish(name, origin = null) {
      let set = pending.get(name);
      if (!set) pending.set(name, (set = new Set()));
      if (set.has(origin)) {
        // 既知の発信元
      } else if (set.size >= MAX_ORIGINS) {
        set.add(null);
      } else {
        set.add(origin);
      }
      if (timers.has(name)) return;
      const timer = setTimeout(() => flush(name), throttleMs);
      // 購読者 0 でも束ねるので、タイマーがプロセスの終了を引き止めないようにする
      timer.unref?.();
      timers.set(name, timer);
    },
    closeAll() {
      const targets = [...subscribers];
      subscribers.clear();
      clearTimers();
      for (const subscriber of targets) {
        try {
          subscriber.close();
        } catch (err) {
          logger.warn(MOD, 'Failed to close a subscriber', { err: String(err) });
        }
      }
    },
    subscriberCount: () => subscribers.size,
    currentId: () => log.currentId(),
    changesSince: (id) => log.changesSince(id)
  };
}

let instance = createServerEventHub();

/** アプリ全体で 1 つの通知役。差し替えに追従するよう Proxy 的に委譲する */
export const serverEvents: ServerEventHub = {
  subscribe: (s) => instance.subscribe(s),
  publish: (n, o) => instance.publish(n, o),
  closeAll: () => instance.closeAll(),
  subscriberCount: () => instance.subscriberCount(),
  currentId: () => instance.currentId(),
  changesSince: (id) => instance.changesSince(id)
};

/** テスト用：購読者とタイマーを全て捨てて作り直す */
export function resetServerEventsForTest(): void {
  instance.closeAll();
  instance = createServerEventHub();
}
