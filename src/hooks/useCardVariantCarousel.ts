/**
 * コンテンツ一覧カードのサムネイル上でバリアント（variantGroup）を切り替えるカルーセル。
 *
 * 利用元: CardThumbnail（矢印タップ / 横スワイプ / 横・Shiftホイールの3経路から index を更新）
 * 依存: gestureCore（TAP_THRESHOLD / pointerDistance）
 * 注意:
 *   - 表示位置の永続化はこのフックの責務ではない。初期位置は initialIndex で受け取り、
 *     保存は呼び出し側（CardThumbnail が cardVariantStore へ書き込む）が行う。仮想リストの
 *     アンマウントやページ往復をまたいでも表示中バリアントが維持されるのはこの分担による。
 *   - ホイール: useCardVariantWheelNav に分離（横方向優勢または Shift+ホイールのみ切替、
 *     クールダウン付き。詳細はそちらの JSDoc 参照）。
 *   - 横スワイプ（touch/pen のみ、mouse は無視）: 移動量が TAP_THRESHOLD を超えた時点で
 *     縦横どちらが優勢かを1回だけ判定して軸をロックする（useRowScrub と同じ軸ロック方式）。
 *     横確定後は非パッシブ touchmove で preventDefault し、一覧の縦スクロールを抑止する。
 *     縦確定時は何もせず（preventDefault しない）一覧スクロールへ委譲する。
 *   - 指追従: 横確定後は毎 pointermove で dragDx（開始点からの生 dx、px）を更新し、
 *     isDragging=true を返す。描画側（CardVariantThumbnail）はドラッグ中 transition を
 *     切って translateX に dragDx を加算し、リリース時は dragDx=0 + transition 復帰で
 *     「現在位置 → 確定 index 位置」へ 1 本のスナップアニメになる。端（先頭で戻り方向 /
 *     末尾で進み方向）は RUBBER_BAND_FACTOR で圧縮する（viewer の
 *     useViewerSlideTrackState と同じ考え方・同値）。
 *   - リリース時、横確定 かつ「|dx| がコミット閾値（幅の25%、最低40px）以上」または
 *     「velocity（|dx|/経過ms）が SNAP_VELOCITY 以上の高速フリック」なら 1 バリアント分だけ
 *     切替える（useViewerSlideGestures と同じ距離 OR 速度判定）。矢印ボタン上の操作は無視する。
 *   - 横スワイプでコミットした直後は consumeSuppressedClick() が一度だけ true を返す。
 *     呼び出し側はこれでスワイプ直後のクリック（サムネを開く動作）を1回だけ握り潰す
 *     （useRowScrub.consumeSuppressedClick と同型）。呼び出し側は消費時に必ず
 *     e.stopPropagation() も行うこと（親要素の onClick まで伝播すると詳細ページ等へ
 *     誤遷移する）。また、この抑止フラグは次の pointerdown で強制的に解除される
 *     （click を合成しない端末で未消費のまま残り、次の意図的なタップまで誤って
 *     飲み込むのを防ぐため）。
 *   - pointerdown は capture フェーズで登録する。TrackRow（useRowScrub）は pointerdown で
 *     stopPropagation するため、bubble フェーズだと行の上から始めたスワイプを検知できない。
 *     capture は祖先→子の順で先に発火するため、stopPropagation の影響を受けずに開始位置を
 *     記録できる（pointermove/pointerup は行側が止めないため bubble のままで届く）。
 *     横方向が確定した瞬間、開始要素（行など）へ合成 pointercancel を1回 dispatch し、
 *     useRowScrub 側の待機中ジェスチャを手放させる。この合成 dispatch が自分自身の
 *     pointerup/pointercancel リスナーにバブルして誤って自ジェスチャをリセットしないよう
 *     suppressNextOwnCancelRef で直前直後をガードする。
 *   - 上記ハンドオフは「長押し確立前の素早い横スワイプ」のみを対象とする。TrackRow の
 *     長押しスクラブが既に確立している場合は、以降そのジェスチャの onMove を即 return させて
 *     カルーセル側の軸ロック/ハンドオフ/スワイプ判定を一切行わない（capturedByChildRef）。
 *     確立の検知には useRowScrub が長押し成立時に bubble 発火する 'ta:rowscrubstart'
 *     カスタムイベントを使う。ブラウザ標準の gotpointercapture は touch の pointerdown
 *     ごとに暗黙のポインタキャプチャで発火してしまい（実際に長押しが成立したかを区別できない）
 *     誤ってスワイプ自体を潰す回帰を招くため、信号としては採用しない。
 *     これにより「素早いスワイプ＝バリアント切替」「長押し確立後の横移動＝スクラブ専有」に
 *     自然に分離される（子孫側 TrackRow は無改修、useRowScrub は発火行のみ追加）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { TAP_THRESHOLD } from './viewer/gestureCore';
import { useCardVariantWheelNav } from './useCardVariantWheelNav';

const SWIPE_COMMIT_MIN_PX = 40;
const SWIPE_COMMIT_RATIO = 0.25;
// 高速フリックのコミット判定（px/ms）。viewer の useViewerSlideGestures と同値
const SNAP_VELOCITY = 0.5;
// 端で戻り/進み方向へドラッグした時の圧縮率。viewer の useViewerSlideTrackState と同値
const RUBBER_BAND_FACTOR = 0.3;

type Axis = 'horizontal' | 'vertical' | null;

function clampIndex(index: number, count: number): number {
  return Math.min(Math.max(index, 0), Math.max(count - 1, 0));
}

/**
 * @param initialIndex 初期表示位置。呼び出し側（CardThumbnail）が cardVariantStore から
 *   解決して渡す（カードのアンマウント／ページ往復をまたいで表示中バリアントを維持するため）。
 */
export function useCardVariantCarousel(
  elRef: React.RefObject<HTMLElement | null>,
  count: number,
  initialIndex = 0
) {
  const [index, setIndexRaw] = useState(() => clampIndex(initialIndex, count));
  const [dragDx, setDragDx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const suppressClickRef = useRef(false);
  // ジェスチャ effect の deps に index を足すと index 変更のたびに再購読され
  // 進行中ジェスチャのローカル状態が飛ぶため、ref ミラー経由で最新値を参照する
  const indexRef = useRef(index);
  useEffect(() => {
    indexRef.current = index;
  });

  // 外部（別作品への差し替え時の再シード）から表示位置を直接指定する。範囲外はクランプする
  const setIndex = useCallback((next: number) => setIndexRaw(clampIndex(next, count)), [count]);

  const goNext = useCallback(() => {
    setIndexRaw((i) => Math.min(i + 1, count - 1));
  }, [count]);

  const goPrev = useCallback(() => {
    setIndexRaw((i) => Math.max(i - 1, 0));
  }, []);

  // ホイール（横優勢 / Shift+ホイール）経路は useCardVariantWheelNav に分離
  useCardVariantWheelNav(elRef, count, goNext, goPrev);

  useEffect(() => {
    const el = elRef.current;
    if (!el || count <= 1) return;

    const startRef: { current: { x: number; y: number } | null } = { current: null };
    const startTimeRef: { current: number } = { current: 0 };
    const pointerIdRef: { current: number | null } = { current: null };
    const axisRef: { current: Axis } = { current: null };
    const widthRef: { current: number } = { current: 0 };
    const downTargetRef: { current: HTMLElement | null } = { current: null };
    const suppressNextOwnCancelRef: { current: boolean } = { current: false };
    const capturedByChildRef: { current: boolean } = { current: false };

    const reset = () => {
      startRef.current = null;
      pointerIdRef.current = null;
      axisRef.current = null;
      downTargetRef.current = null;
      capturedByChildRef.current = false;
    };

    const onDown = (e: PointerEvent) => {
      // 新しいジェスチャ開始時に前回スワイプの抑止フラグを解除する。
      // touchmove を preventDefault した端末では click が合成されず未消費のまま残ることがあり、
      // 放置すると次の意図的なタップの click まで誤って飲み込んでしまうため。
      suppressClickRef.current = false;
      capturedByChildRef.current = false;
      if (e.pointerType === 'mouse') return;
      if ((e.target as HTMLElement | null)?.closest?.('button')) return;
      startRef.current = { x: e.clientX, y: e.clientY };
      startTimeRef.current = Date.now();
      pointerIdRef.current = e.pointerId;
      axisRef.current = null;
      downTargetRef.current = e.target as HTMLElement | null;
      widthRef.current = el.getBoundingClientRect().width;
    };

    const onRowScrubStart = (e: Event) => {
      // 子孫（TrackRow）が長押しスクラブを確立した＝以降このジェスチャはカルーセルに
      // 関与させない（onMove を即 return させる）。gotpointercapture ではなく
      // useRowScrub 発の明示イベントで判定する（理由は上記 JSDoc 参照）。
      const detail = (e as CustomEvent<{ pointerId: number }>).detail;
      if (detail?.pointerId === pointerIdRef.current) {
        capturedByChildRef.current = true;
        // 追従中だった場合は元位置へ戻す（transition が復帰するのでスナップで戻る）
        setDragDx(0);
        setIsDragging(false);
      }
    };

    const onMove = (e: PointerEvent) => {
      if (capturedByChildRef.current) return; // 子孫がポインタを専有中はカルーセルは何もしない
      const start = startRef.current;
      if (!start || e.pointerId !== pointerIdRef.current) return;
      const dx = e.clientX - start.x;
      if (!axisRef.current) {
        const dy = e.clientY - start.y;
        if (Math.hypot(dx, dy) <= TAP_THRESHOLD) return;
        axisRef.current = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
        if (axisRef.current === 'horizontal') {
          setIsDragging(true);
          if (downTargetRef.current) {
            // トラック行等、pointerdown で stopPropagation する子要素へ合成 pointercancel を送り、
            // useRowScrub 側の待機中の長押し/スクラブを安全に手放させる（useRowScrub 側は無改修）。
            suppressNextOwnCancelRef.current = true;
            downTargetRef.current.dispatchEvent(
              new PointerEvent('pointercancel', { bubbles: true, pointerId: e.pointerId })
            );
            suppressNextOwnCancelRef.current = false;
          }
        }
      }
      if (axisRef.current !== 'horizontal') return;
      // 指追従: 端（先頭で戻り方向 / 末尾で進み方向）はラバーバンド圧縮
      const atEdge =
        (dx > 0 && indexRef.current === 0) || (dx < 0 && indexRef.current === count - 1);
      setDragDx(atEdge ? dx * RUBBER_BAND_FACTOR : dx);
    };

    const onUp = (e: PointerEvent) => {
      if (suppressNextOwnCancelRef.current) return; // 自分が発火した合成 pointercancel は無視
      if (e.pointerId !== pointerIdRef.current) return; // 無関係なポインタは進行中の自ジェスチャに影響させない
      const start = startRef.current;
      if (start && axisRef.current === 'horizontal') {
        const dx = e.clientX - start.x;
        const commitThreshold = Math.max(
          SWIPE_COMMIT_MIN_PX,
          widthRef.current * SWIPE_COMMIT_RATIO
        );
        // 距離 OR 速度（高速フリック）でコミット。viewer の useViewerSlideGestures と同式
        const elapsed = Date.now() - startTimeRef.current;
        const velocity = elapsed > 0 ? Math.abs(dx) / elapsed : Infinity;
        if (Math.abs(dx) >= commitThreshold || velocity >= SNAP_VELOCITY) {
          if (dx < 0) goNext();
          else goPrev();
          suppressClickRef.current = true;
        }
      }
      // コミット時は同一バッチで index も変わるため、描画は「ドラッグ中の現在位置 →
      // 確定 index 位置」へ transition 1 本でスナップする（キャンセル時は元位置へ戻る）
      setDragDx(0);
      setIsDragging(false);
      reset();
    };

    const onTouchMove = (e: TouchEvent) => {
      // 横方向確定後のみネイティブ縦スクロール（touch-pan-y）を抑止する。未確定・縦確定時は素通し。
      if (axisRef.current === 'horizontal') e.preventDefault();
    };

    el.addEventListener('pointerdown', onDown, { capture: true });
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('ta:rowscrubstart', onRowScrubStart);
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', onDown, { capture: true });
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('ta:rowscrubstart', onRowScrubStart);
      el.removeEventListener('touchmove', onTouchMove);
    };
  }, [elRef, count, goNext, goPrev]);

  const consumeSuppressedClick = useCallback((): boolean => {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    return true;
  }, []);

  return {
    index,
    dragDx,
    isDragging,
    isFirst: index === 0,
    isLast: index === count - 1,
    setIndex,
    goNext,
    goPrev,
    consumeSuppressedClick
  };
}
