/**
 * 責務: 本文面のマウスホイール操作。
 *       ページ送りモード: 下=次 / 上=前 のページ送り。
 *       スクロールモード（横書き）: 何もしない（ネイティブの縦スクロールに委譲）。
 *       スクロールモード（縦書き）: ホイールの上下を横方向のスクロールへ変換する。
 * 利用元: useDocumentViewerOrchestrator（DocumentViewerBody の本文コンテナ）
 * 依存: utils/document/readingScroll の wheelToReadingDelta（符号と deltaMode の換算）
 * 注意: 画像ビューアー（useViewerWheel）と同じく閾値・クールダウンを持たない
 *       ＝ 1 イベント 1 ページ送り（操作体験を画像ビューアーに揃える方針）。
 *       ページ全体のスクロールを止めるため passive: false + preventDefault が必須で、
 *       React の onWheel（passive 扱い）では preventDefault できないため native 購読する。
 *       縦書きでもホイール下＝読み進む（ページ送り・スクロールで一貫）。
 *       **横書きのスクロールモードではリスナーを貼らない**（preventDefault すると
 *       ネイティブスクロールを殺してしまうため）。
 *       モーダル表示中は enabled=false にして呼び出し側で殺すこと。
 *       **購読対象は RefObject でなく素の要素（el）で受ける**。本文ロード中は要素が未マウントで、
 *       RefObject を依存にすると初回 null のまま再購読されない（callback ref で state 化して渡す）。
 *       ハンドラは useEffectEvent で安定化し、購読 effect の依存は購読の有無を決める
 *       el / enabled / scrollMode / writingMode のみ（orchestrator の next/prev は毎レンダー
 *       新規アローのため、依存に入れると非 passive リスナーが毎レンダー貼り直される）。
 */
import { useEffect, useEffectEvent } from 'react';
import { wheelToReadingDelta } from '../../../utils/document/readingScroll';

interface DocumentWheelOptions {
  /** 購読対象の本文コンテナ。未マウントなら null（後から要素が来たら購読する） */
  el: HTMLElement | null;
  enabled: boolean;
  next: () => void;
  prev: () => void;
  writingMode?: 'horizontal' | 'vertical';
  /** 連続スクロールモードか（省略時はページ送り） */
  scrollMode?: boolean;
  /** スクロールモードの読み進み方向への相対スクロール */
  scrollByReading?: (delta: number) => void;
  /** スクロール方向の1画面サイズ（deltaMode=page の換算に使う） */
  viewportExtent?: number;
}

export function useDocumentWheel(options: DocumentWheelOptions): void {
  const { el, enabled, next, prev, scrollMode, writingMode, scrollByReading, viewportExtent } =
    options;

  // useEffectEvent により最新の next/prev/scrollByReading を参照しつつ、購読 effect の再実行を防ぐ
  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (!el) return; // 購読 effect のガードで保証されるが、型のため明示する
    event.preventDefault();
    if (scrollMode) {
      const delta = wheelToReadingDelta(event, viewportExtent ?? el.clientHeight);
      if (delta !== 0) scrollByReading?.(delta);
      return;
    }
    // 縦の移動量を優先し、無ければ横（トラックパッドの横フリック等）を見る
    const delta = event.deltaY !== 0 ? event.deltaY : event.deltaX;
    if (delta === 0) return;
    if (delta > 0) next();
    else prev();
  });

  useEffect(() => {
    if (!el || !enabled) return;
    // 横書きのスクロールモードはブラウザ標準の縦スクロールがそのまま正しい
    if (scrollMode && writingMode !== 'vertical') return;
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [el, enabled, scrollMode, writingMode]);
}
