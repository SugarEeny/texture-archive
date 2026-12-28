/**
 * 責務: スマホ（タッチサーフェス）での指追従スワイプによるページ送り。ドラッグ量を
 *       DocumentPageTrack のトラック内側（data-track-inner）の transform へ直接書き、
 *       リリース時にコミット / 復帰する。スワイプ直後の合成 click を握り潰して二重ページ送りを防ぐ。
 * 利用元: useDocumentViewerOrchestrator（ページ送りモードかつタッチサーフェスのときだけ有効）
 * 依存: gestureCore（attachPointerHandlers / TAP_THRESHOLD）/ swipeCommit（コミット判定・定数）/
 *       paginationMeasure の DOCUMENT_PAGE_GAP
 * 注意: ドラッグ量は「左が負」の物理 translateX。**両モードとも横スライド**でめくる。
 *       ドラッグ量は state に載せず、attachTrackInner で受け取った data-track-inner へ直接
 *       transform を書く（pointermove 毎の再レンダー排除、rerender-use-ref-transient-values）。
 *       コミット完了時は DOM の transform リセットと nav 更新（ページ swap レンダリング）を
 *       flushSync で同一タスクに収め、切り替わりの瞬間のジャンプを防ぐ。attach 時に transform を
 *       初期化するのは、scroll↔paged 切替等の再マウントで古い transform が残らないため。
 *       DocumentPageTrack が prev/current/next の3スロットを横に並べ、このドラッグ量でトラックを
 *       translateX スライドさせる（隣スロット＝隣ページが端から入る）。隣スロットは隣接チャンクも
 *       先読み描画するため、**チャンク境界をまたいでもスライドする**。
 *       次ページの向きは書字方向で変わる。**横書き=左スワイプ / 縦書き=右スワイプ**が次ページ
 *       （縦書き vertical-rl は右→左に読み進むため。漫画 RTL ビューアーと同じ規約）。論理方向の
 *       反転は resolveSwipe / commit（swipeCommit）が担い、視覚（指追従）は常に物理 translateX。
 *       ラバーバンド（進めない演出）と瞬間切替は**文書の先頭/末尾のみ**（atNextEdge/atPrevEdge が
 *       true になるのは文書端だけ。隣ページが存在しないため）。
 *       **`turn(dir)` は指ドラッグ以外（PC のキー/タップ/ホイール）から同じ commit アニメを起こす
 *       プログラム的入口**。`enabled` はポインタ購読（ドラッグ）だけの門番なので、`enabled=false`
 *       （PC）でも `turn` は機能する。アニメ中（timer 稼働中）の再 `turn` は握り潰す
 *       （ホイール連打・キーリピートで多重ページ送りしない）。文書端では commit 距離 0 ＝即時。
 *       **アニメ中のタップ（タッチはタップでも pointerdown が発火する）は進行中コミットを壊さない**：
 *       onDown ではタイマーを止めず（duringAnim を記録）、タップ止まりなら onUp で何もせず合成 click を
 *       握り潰してコミットを完走させる。実ドラッグ（onMove で閾値超え）を検知したときだけコミットを
 *       中断して指に引き取る。これでスマホのタップ連打が1ページずつ順送りになる（漫画 useViewerSlideGestures
 *       と同じ「新しい pointerdown が進行中コミットを壊さない」方式）。
 *       optsRef を毎レンダー更新し effect 依存は [el] のみ（next/prev は非メモ化の素の関数で、
 *       依存に入れるとポインタ購読が毎レンダー貼り直しになる）。commit も effect 内に置いたまま
 *       turnRef 経由で公開し、effect 依存に commit を足さずに済ませる。
 *       **購読対象は RefObject でなく素の要素（el）で受ける**。本文ロード中は要素が未マウントで、
 *       RefObject を依存にすると初回 null のまま二度と再購読されず、購読が一度も張られない
 *       （要素は callback ref で state 化して渡す。useContainerSize / useDocumentScroll と同方式）。
 */
import { useCallback, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { TAP_THRESHOLD, attachPointerHandlers } from '../gestureCore';
import { SNAP_DURATION_MS, dragFollow, resolveSwipe } from './swipeCommit';

export interface DocumentSwipeOptions {
  /** 購読対象の本文コンテナ。未マウントなら null（後から要素が来たら購読する） */
  el: HTMLElement | null;
  /** ページ送りモード かつ タッチサーフェス かつ モーダル非表示 のときだけ true */
  enabled: boolean;
  writingMode: 'horizontal' | 'vertical';
  /** コンテナ全幅（＝トラックのスロット間隔＝コミット距離。閾値もこの 30%）。両モードとも横スライド */
  extent: number;
  /** 次ページを描画できない（＝文書の先頭/末尾）→ ラバーバンドにする */
  atNextEdge: boolean;
  atPrevEdge: boolean;
  canNext: boolean;
  canPrev: boolean;
  next: () => void;
  prev: () => void;
  /** 文書の末尾で、さらに次へのスワイプをしたとき（読了画面を開く） */
  onOverscrollNext?: () => void;
}

export interface DocumentSwipeApi {
  /**
   * DocumentPageTrack の data-track-inner を受け取る callback ref。ドラッグ量はこの要素の
   * transform へ直接書かれる（state を経由しない）。attach 時に transform を初期化する
   */
  attachTrackInner: (el: HTMLDivElement | null) => void;
  /** スワイプ由来の合成 click なら true を1回だけ返す（タップ処理を飛ばす） */
  consumeSuppressedClick: () => boolean;
  /**
   * 指ドラッグ以外（PC のキー/タップ/ホイール）から commit アニメでページ送りする。
   * アニメ中の再要求は無視する。`enabled` に関わらず機能する。
   */
  turn: (dir: 'next' | 'prev') => void;
}

interface DragStart {
  x: number;
  y: number;
  time: number;
  /**
   * この pointerdown がコミット / 復帰アニメの最中に始まったか。
   * true の間は進行中コミットを尊重し、実ドラッグ（onMove の閾値超え）を検知して初めて引き取る。
   */
  duringAnim: boolean;
}

export function useDocumentSwipe(options: DocumentSwipeOptions): DocumentSwipeApi {
  const optsRef = useRef(options);
  optsRef.current = options;
  const startRef = useRef<DragStart | null>(null);
  const suppressClickRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const trackInnerRef = useRef<HTMLDivElement | null>(null);
  // effect 内で定義した commit をプログラム的ページ送り（turn）へ公開するための中継。
  // commit を effect 内に留めることで effect 依存に commit を足さずに済む
  const turnRef = useRef<((dir: 'next' | 'prev') => void) | null>(null);

  // attach 時に transform / transition を初期化し、scroll↔paged 切替等の再マウントを挟んでも
  // 必ず初期位置（translateX(0)・transition なし）から始まることを保証する
  const attachTrackInner = useCallback((el: HTMLDivElement | null) => {
    trackInnerRef.current = el;
    if (!el) return;
    el.style.transition = 'none';
    el.style.transform = 'translateX(0px)';
  }, []);

  const { el } = options;

  useEffect(() => {
    if (!el) return;

    const clearTimer = () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = null;
    };

    /** トラック内側へ直接 transform を書く（未 attach なら no-op）。animate=true はコミット/復帰アニメ */
    const applyTransform = (px: number, animate: boolean) => {
      const inner = trackInnerRef.current;
      if (!inner) return;
      inner.style.transition = animate ? `transform ${SNAP_DURATION_MS}ms ease-out` : 'none';
      inner.style.transform = `translateX(${px}px)`;
    };

    /** コミット時に動かす距離。0 ならアニメせず瞬間切替する */
    const commitDistance = (dir: 'next' | 'prev'): number => {
      const o = optsRef.current;
      // 隣ページ（隣スロット）が DOM に無い＝文書端なら瞬間切替。それ以外は1画面ぶん
      // （トラックのスロット間隔＝コンテナ全幅＝extent）スライドさせる
      const edge = dir === 'next' ? o.atNextEdge : o.atPrevEdge;
      return edge ? 0 : o.extent;
    };

    const commit = (dir: 'next' | 'prev') => {
      const distance = commitDistance(dir);
      const run = () => {
        const o = optsRef.current;
        if (dir === 'next') o.next();
        else o.prev();
      };
      if (distance === 0) {
        // 文書端の瞬間切替。transform は既に 0 付近だが明示リセットして状態を確定する
        applyTransform(0, false);
        run();
        return;
      }
      // 指の離した物理方向へ滑らせて画面外に出す（横書き=next は左 / 縦書き=next は右）
      const slidePositive =
        optsRef.current.writingMode === 'vertical' ? dir === 'next' : dir === 'prev';
      applyTransform(slidePositive ? distance : -distance, true);
      clearTimer();
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        // DOM の transform リセット（transition なし）と nav 更新のページ swap レンダリングを
        // flushSync で同一タスクに収める。transform の最終値が一致するため、切り替わりの瞬間に
        // ジャンプしない（state 時代の「setDragOffset(0) と run() の同一バッチ」と同等の保証）。
        // 順序は必ず DOM リセット → flushSync(run)
        applyTransform(0, false);
        flushSync(run);
      }, SNAP_DURATION_MS);
    };

    const cancel = () => {
      applyTransform(0, true);
      clearTimer();
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        // 復帰アニメ完了。以後のドラッグが即時反映されるよう transition を切る
        applyTransform(0, false);
      }, SNAP_DURATION_MS);
    };

    // PC のキー/タップ/ホイールから同じ commit アニメを起こすプログラム的入口。
    // アニメ中（timer 稼働中）の再要求は握り潰す（多重ページ送り防止）
    turnRef.current = (dir: 'next' | 'prev') => {
      if (timerRef.current !== null) return;
      commit(dir);
    };

    const onDown = (event: PointerEvent) => {
      // click を合成しない端末で抑止フラグが残り、次のタップを飲むのを防ぐ
      suppressClickRef.current = false;
      const o = optsRef.current;
      if (!o.enabled || event.pointerType === 'mouse') return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) return;
      // アニメ中はここでタイマーを止めない（止めるとタップの pointerdown が進行中コミットの
      // nav.next を殺し、連打で進めず元ページへ戻る不具合になる）。タップならコミットを完走させ、
      // 実ドラッグは onMove の移動量検知で初めて引き取る。idle 時は timer が null なので記録のみ
      const duringAnim = timerRef.current !== null;
      startRef.current = { x: event.clientX, y: event.clientY, time: Date.now(), duringAnim };
    };

    const onMove = (event: PointerEvent) => {
      const start = startRef.current;
      if (!start) return;
      const o = optsRef.current;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (Math.hypot(dx, dy) > TAP_THRESHOLD) {
        suppressClickRef.current = true;
        // アニメ中に始まった「実ドラッグ」だと確定した瞬間に、進行中コミットを中断して指へ引き取る。
        // transition はこの後（同一ハンドラ内）に必ず通る applyTransform(_, false) が切るため、
        // ここではタイマー停止のみでよい
        if (start.duringAnim) {
          clearTimer();
          start.duringAnim = false;
        }
      }
      // アニメ中の微小移動（タップ相当）は追従させない（進行中コミットを尊重する）
      if (start.duringAnim) return;
      // 縦方向が支配的ならジェスチャを放棄する（テキスト選択・スクロールの意図）
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > TAP_THRESHOLD) {
        startRef.current = null;
        applyTransform(0, false);
        return;
      }
      applyTransform(dragFollow(dx, o.atNextEdge, o.atPrevEdge, o.writingMode), false);
    };

    const onUp = (event: PointerEvent) => {
      const start = startRef.current;
      if (!start) return;
      startRef.current = null;
      const o = optsRef.current;
      // アニメ中に始まりタップで終わったジェスチャ（実ドラッグにならなかった）は、進行中コミットを
      // 完走させるため何もしない。合成 click も握り潰してタップめくりの二重発火を防ぐ
      if (
        start.duringAnim &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) < TAP_THRESHOLD
      ) {
        suppressClickRef.current = true;
        return;
      }
      const gesture = {
        primary: event.clientX - start.x,
        cross: event.clientY - start.y,
        elapsedMs: Date.now() - start.time,
        extent: o.extent,
        writingMode: o.writingMode,
        canNext: o.canNext,
        canPrev: o.canPrev
      };
      const outcome = resolveSwipe(gesture);
      if (outcome === 'tap') {
        applyTransform(0, false);
        return;
      }
      if (outcome === 'cancel') {
        cancel();
        // 末尾なので戻されたが、次ページがあれば送れていたスワイプ
        if (!o.canNext && resolveSwipe({ ...gesture, canNext: true }) === 'next') {
          o.onOverscrollNext?.();
        }
        return;
      }
      commit(outcome);
    };

    const detach = attachPointerHandlers(el, { onDown, onMove, onUp });
    return () => {
      detach();
      clearTimer();
      turnRef.current = null;
    };
  }, [el]);

  const consumeSuppressedClick = (): boolean => {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    return true;
  };

  // el 未マウント間は no-op（turnRef 未設定）。安定参照で返してキー/ホイール購読の貼り直しを避ける
  const turn = useCallback((dir: 'next' | 'prev') => turnRef.current?.(dir), []);

  return { attachTrackInner, consumeSuppressedClick, turn };
}
