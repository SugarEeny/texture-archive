/**
 * 責務: 閲覧セッションの一生（開始 → 定期ハートビート → 確定）を引き受ける。
 *       ビューアー側は「今どこを見ているか」「どれだけ消費したか」を渡すだけでよい。
 * 利用元: useViewerOrchestrator（画像）/ useDocumentViewerOrchestrator（文章）/
 *         PersistentVideoProvider / PersistentAudioProvider
 * 依存: api.startViewSession / api.beatViewSession、createViewSessionAccumulator
 * 注意:
 *   - **アンマウントで即 final を送らない**。React StrictMode の mount→cleanup→mount で
 *     1回の閲覧が2セッションに割れるため、猶予タイマーを張って「同じキーで戻ってきたら継続」する。
 *     開発サーバを常用するので、水増しが本番データに残ると後から区別できない
 *   - **`visibilityState === 'hidden'` で打ち切らない**。PiP や音声のバックグラウンド再生は
 *     ビューアー外で続くため、隠れた時は keepalive の中間ハートビート（final ではない）を送る
 *   - **session オブジェクトを依存に取らない**。PersistentVideoProvider の changeQuality は
 *     setSession で参照ごと差し替えるので、画質切替のたびにセッションが分裂する
 *   - 開始 POST が失敗した場合はハートビートを一切送らない（sessionId を持たないため）
 */
import { useCallback, useEffect, useRef } from 'react';
import { api } from '../../services/api';
import type { ViewUnitKind } from '../../services/api/statsApi';
import {
  createViewSessionAccumulator,
  type ViewSessionAccumulator
} from '../../utils/viewSessionAccumulator';

const HEARTBEAT_MS = 30_000;
/** アンマウント後にこの時間だけ確定を待つ（StrictMode の再マウントを同一セッションに保つ） */
const CLOSE_GRACE_MS = 3_000;
const DEFAULT_IDLE_LIMIT_MS = 300_000;

/** 猶予中のセッション。アンマウントで ref が失われるためモジュールに置く */
const pendingClose = new Map<string, { sessionId: number; timer: ReturnType<typeof setTimeout> }>();

export function resetViewSessionsForTest(): void {
  for (const p of pendingClose.values()) clearTimeout(p.timer);
  pendingClose.clear();
}

export interface UseViewSessionParams {
  contentId: number;
  fileIndex?: number;
  unitKind: ViewUnitKind;
  /** 設定で記録を切っている場合は false */
  enabled?: boolean;
  /** 動画・音声のみ: 再生中か。ページ系は省略（表示中は常にアクティブ扱い） */
  isPlaying?: boolean;
  idleLimitMs?: number;
  startPos?: number;
  /**
   * 確定の直前（アキュムレータを捨てる前）に呼ばれる。最後に見ていたページの消費量は
   * ここで `commitUnits` する。**呼び出し側で cleanup を書いてはいけない** — cleanup は
   * フックの登録順に走るので、`useViewSession` より後ろに置いた cleanup では
   * アキュムレータが既に捨てられていて no-op になり、最後のページが黙って落ちる
   */
  onBeforeClose?: () => void;
}

export interface ViewSessionHandle {
  /** ページを離れた時に、そのページで消費した量（枚数 / 文字数）を渡す */
  commitUnits: (amount: number) => void;
  /** 動画・音声: 作品尺の進み。負値と大きすぎる跳びは内部で捨てられる */
  addContentMs: (deltaMs: number) => void;
  setPos: (pos: number) => void;
}

export function useViewSession(params: UseViewSessionParams): ViewSessionHandle {
  const { contentId, fileIndex = 0, unitKind, enabled = true, isPlaying, startPos } = params;
  const idleLimitMs = params.idleLimitMs ?? DEFAULT_IDLE_LIMIT_MS;

  const sessionIdRef = useRef<number | null>(null);
  const accRef = useRef<ViewSessionAccumulator | null>(null);
  // 再生状態は ref で読む。依存に入れるとセッションが再作成される
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const onBeforeCloseRef = useRef(params.onBeforeClose);
  onBeforeCloseRef.current = params.onBeforeClose;

  /** 溜まった差分を送る。sessionId が無い間は捨てずに溜めたままにする */
  const flush = useCallback((opts: { final?: boolean; keepalive?: boolean } = {}) => {
    const id = sessionIdRef.current;
    const acc = accRef.current;
    if (!id || !acc) return;
    acc.tick(Date.now());
    const delta = acc.drain();
    if (!delta && !opts.final) return;
    void api.beatViewSession(
      id,
      { ...(delta ?? { activeMsDelta: 0, unitDeltas: [0, 0, 0, 0, 0] }), ...opts },
      { keepalive: opts.keepalive ?? false }
    );
  }, []);

  useEffect(() => {
    if (!enabled || !contentId) return;
    const key = `${contentId}:${fileIndex}`;

    // 猶予中に同じ作品へ戻ってきたら、そのセッションをそのまま続ける
    const revived = pendingClose.get(key);
    if (revived) {
      clearTimeout(revived.timer);
      pendingClose.delete(key);
      sessionIdRef.current = revived.sessionId;
    } else {
      sessionIdRef.current = null;
    }

    const acc = createViewSessionAccumulator({
      idleLimitMs,
      // 動画・音声は再生中に操作が無いのが普通なので、時間切れで打ち切らない
      applyIdleTimeout: unitKind !== 'ms'
    });
    acc.start(Date.now());
    // ページ系は開いていれば見ているものとして数え、動画・音声は再生状態に従う
    acc.setActive(unitKind === 'ms' ? (isPlayingRef.current ?? false) : true, Date.now());
    accRef.current = acc;

    let disposed = false;
    if (!sessionIdRef.current) {
      void api
        .startViewSession({
          contentId,
          fileIndex,
          unitKind,
          ...(startPos !== undefined ? { startPos } : {})
        })
        .then((id) => {
          // 開始応答が返る前に離脱していたら、そのセッションは使わない
          if (!disposed) sessionIdRef.current = id;
        })
        .catch(() => undefined);
    }

    const beat = setInterval(() => flush(), HEARTBEAT_MS);
    // 裏に回った時は「打ち切り」ではなく中間の確定。PiP と音声はここから先も再生が続く
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush({ keepalive: true });
    };
    const onPageHide = () => flush({ final: true, keepalive: true });
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      disposed = true;
      clearInterval(beat);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);

      // アキュムレータを捨てる前に、呼び出し側へ最後の確定機会を渡す
      // （ここを飛ばすと、閉じる直前まで見ていたページが必ず落ちる）
      onBeforeCloseRef.current?.();

      const id = sessionIdRef.current;
      const dying = accRef.current;
      accRef.current = null;
      sessionIdRef.current = null;
      if (!id || !dying) return;

      dying.tick(Date.now());
      const delta = dying.drain();
      // ここで final を送ると StrictMode の再マウントでセッションが割れる。
      // 猶予を置き、戻ってこなければ確定する
      const timer = setTimeout(() => {
        pendingClose.delete(key);
        void api.beatViewSession(id, { ...(delta ?? {}), final: true }, { keepalive: true });
      }, CLOSE_GRACE_MS);
      pendingClose.set(key, { sessionId: id, timer });
    };
  }, [contentId, fileIndex, unitKind, enabled, idleLimitMs, startPos, flush]);

  // 再生状態の変化はセッションを作り直さずアキュムレータへ伝える
  useEffect(() => {
    if (unitKind !== 'ms') return;
    accRef.current?.setActive(isPlaying ?? false, Date.now());
  }, [isPlaying, unitKind]);

  const commitUnits = useCallback((amount: number) => {
    accRef.current?.commitUnits(Date.now(), amount);
  }, []);
  const addContentMs = useCallback((deltaMs: number) => {
    accRef.current?.addContentMs(deltaMs);
  }, []);
  const setPos = useCallback((pos: number) => {
    accRef.current?.setPos(pos);
  }, []);

  return { commitUnits, addContentMs, setPos };
}
