/**
 * 責務: サーバーからの合図（SSE: GET /api/events）を受ける、タブに 1 本の EventSource を持つモジュールストア
 * 利用元: ServerEventsBridge（enable / disable）/ useServerEvent・useServerEventsStatus（購読）/ userScopedCaches（close）
 * 依存: logger / reconnectDelay / src/types/serverEvents
 * 注意: 合図は「変わった」だけを伝える。束ねはサーバー側（500ms）でやるのでここでは束ねない。
 *       タブが hidden の間は閉じる（visible で enabled かつ接続が無いときだけ開き直す）。
 *       error は readyState で分ける: CONNECTING はブラウザの自動再接続に任せ、
 *       CLOSED（401/403/503 など）は 'lost' を通知して reconnectDelay 後に自前で再接続する。
 *       最後に受けた id（hello 含む）を覚え、自前で開き直す URL に ?lastEventId= で付ける
 *       （サーバーが切れていた間の変化を 1 回再送する）。disable / close で捨て、hidden では捨てない。
 *       EventSource が無い環境（jsdom）では何もしない。
 */
import { SERVER_EVENT_NAMES, SERVER_HELLO_EVENT } from '../types/serverEvents';
import type { ServerEventName, ServerEventPayload } from '../types/serverEvents';
import { logger } from './logger';
import { reconnectDelay } from './serverEvents/reconnectDelay';

export type ServerEventsStatus = 'open' | 'lost';

/** EventSource のうち使う部分だけ（テストで差し替えるため） */
export interface ServerEventSourceLike {
  readonly readyState: number;
  addEventListener(type: string, listener: (ev: Event) => void): void;
  close(): void;
}

const READY_CLOSED = 2;
const EVENTS_URL = '/api/events';

const defaultFactory = (url: string): ServerEventSourceLike =>
  new EventSource(url, { withCredentials: true });

let factory: (url: string) => ServerEventSourceLike = defaultFactory;
let enabled = false;
let source: ServerEventSourceLike | null = null;
let attempt = 0;
let lastEventId = '';
let timer: ReturnType<typeof setTimeout> | null = null;
let eventListeners = new Map<ServerEventName, Set<(payload: ServerEventPayload) => void>>();
let statusListeners = new Set<(s: ServerEventsStatus) => void>();

function supported(): boolean {
  return typeof EventSource !== 'undefined' || factory !== defaultFactory;
}

function isHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

function emitStatus(s: ServerEventsStatus): void {
  for (const l of [...statusListeners]) l(s);
}

function clearTimer(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
}

function closeSource(): void {
  if (source) {
    source.close();
    source = null;
  }
}

function remember(ev: Event): void {
  const id = (ev as MessageEvent<string>).lastEventId;
  if (id) lastEventId = id;
}

function eventsUrl(): string {
  return lastEventId ? `${EVENTS_URL}?lastEventId=${encodeURIComponent(lastEventId)}` : EVENTS_URL;
}

function dispatch(name: ServerEventName, ev: Event): void {
  remember(ev);
  const set = eventListeners.get(name);
  if (!set || set.size === 0) return;
  let payload: ServerEventPayload;
  try {
    payload = JSON.parse((ev as MessageEvent<string>).data) as ServerEventPayload;
  } catch (err) {
    logger.warn('server-events', '合図の data を解釈できませんでした', { name, err });
    return;
  }
  for (const l of [...set]) l(payload);
}

function handleError(es: ServerEventSourceLike): void {
  // CONNECTING はブラウザの自動再接続に任せる
  if (source !== es || es.readyState !== READY_CLOSED) return;
  es.close();
  source = null;
  emitStatus('lost');
  clearTimer();
  timer = setTimeout(() => {
    timer = null;
    connect();
  }, reconnectDelay(attempt));
  attempt += 1;
}

function connect(): void {
  if (!enabled || source || !supported() || isHidden()) return;
  const es = factory(eventsUrl());
  source = es;
  es.addEventListener('open', () => {
    if (source !== es) return;
    attempt = 0;
    emitStatus('open');
  });
  es.addEventListener('error', () => handleError(es));
  // hello は id を覚えるだけで購読者へは配らない
  es.addEventListener(SERVER_HELLO_EVENT, remember);
  for (const name of SERVER_EVENT_NAMES) {
    es.addEventListener(name, (ev) => dispatch(name, ev));
  }
}

function onVisibilityChange(): void {
  if (isHidden()) {
    clearTimer();
    closeSource();
  } else {
    connect();
  }
}

/** 接続を許可する（呼ぶのは ServerEventsBridge だけ）。2 回呼んでも 1 本 */
export function enableServerEvents(): void {
  if (enabled) return;
  enabled = true;
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  connect();
}

export function disableServerEvents(): void {
  enabled = false;
  attempt = 0;
  lastEventId = '';
  clearTimer();
  closeSource();
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }
}

/** ユーザー切替時（userScopedCaches 経由）。disable と同じ */
export function closeServerEvents(): void {
  disableServerEvents();
}

/** 合図を購読する。payload は JSON.parse 済み（第 2 段で origins が載る） */
export function subscribeServerEvent(
  name: ServerEventName,
  cb: (payload: ServerEventPayload) => void
): () => void {
  let set = eventListeners.get(name);
  if (!set) {
    set = new Set();
    eventListeners.set(name, set);
  }
  set.add(cb);
  return () => {
    eventListeners.get(name)?.delete(cb);
  };
}

/** 接続の状態（open: 繋がった / lost: 切れて自前再接続待ち）を購読する */
export function subscribeServerEventsStatus(cb: (s: ServerEventsStatus) => void): () => void {
  statusListeners.add(cb);
  return () => {
    statusListeners.delete(cb);
  };
}

/** テスト専用: EventSource の作り方を差し替える */
export function setEventSourceFactoryForTest(f: (url: string) => ServerEventSourceLike): void {
  factory = f;
}

/** テスト専用: モジュールレベルの状態を初期化する */
export function resetServerEventsForTest(): void {
  disableServerEvents();
  factory = defaultFactory;
  eventListeners = new Map();
  statusListeners = new Set();
}
