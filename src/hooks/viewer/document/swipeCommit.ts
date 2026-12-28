/**
 * 責務: 文章ビューアーのスワイプ判定（純関数）。ドラッグの移動量・速度から
 *       タップ / 次ページ / 前ページ / キャンセル を決め、ドラッグ中の追従量を計算する。
 * 利用元: useDocumentSwipe
 * 依存: gestureCore の TAP_THRESHOLD（画像ビューアーと同じタップ判定距離）
 * 注意: 定数は画像ビューアー（useViewerSlideGestures / useViewerSlideTrackState）と
 *       同値に揃えている。片方だけ変えると2つのビューアーで指の感触がズレる。
 *       primary は「左が負」の物理座標。次ページの向きは書字方向で変わる:
 *       横書き=左スワイプ / 縦書き(vertical-rl は右→左に読み進む)=右スワイプ が次ページ
 *       （漫画 RTL ビューアー useViewerSlideTrackState と同じ規約）。
 */
import { TAP_THRESHOLD } from '../gestureCore';

/** コミットに必要なドラッグ距離（画面の進行方向サイズに対する比） */
export const SNAP_DISTANCE_RATIO = 0.3;
/** 距離が足りなくてもコミットする速度（px/ms） */
export const SNAP_VELOCITY = 0.5;
/** 隣ページが無い方向へドラッグしたときの圧縮率 */
export const RUBBER_BAND_FACTOR = 0.3;
/** コミット / 復帰アニメーションの時間 */
export const SNAP_DURATION_MS = 250;

export type SwipeOutcome = 'tap' | 'next' | 'prev' | 'cancel';

export interface SwipeGesture {
  /** 進行軸の移動量（左が負） */
  primary: number;
  /** 直交軸の移動量 */
  cross: number;
  elapsedMs: number;
  /** 画面の進行方向サイズ */
  extent: number;
  /** 次ページの物理方向を決める（横書き=左 / 縦書き=右） */
  writingMode: 'horizontal' | 'vertical';
  canNext: boolean;
  canPrev: boolean;
}

/** 物理ドラッグの向きが「次ページ方向」か（縦書きは右→左に読み進むため右が次） */
function isForwardNext(primary: number, writingMode: 'horizontal' | 'vertical'): boolean {
  return writingMode === 'vertical' ? primary > 0 : primary < 0;
}

export function resolveSwipe(g: SwipeGesture): SwipeOutcome {
  const moved = Math.hypot(g.primary, g.cross);
  if (moved < TAP_THRESHOLD) return 'tap';

  // 直交軸が支配的なら縦スクロール等の意図とみなして無視する
  if (Math.abs(g.cross) > Math.abs(g.primary) && Math.abs(g.cross) > TAP_THRESHOLD) return 'cancel';

  const velocity = Math.abs(g.primary) / Math.max(g.elapsedMs, 1);
  const committed =
    Math.abs(g.primary) >= g.extent * SNAP_DISTANCE_RATIO || velocity >= SNAP_VELOCITY;
  if (!committed) return 'cancel';

  if (isForwardNext(g.primary, g.writingMode)) return g.canNext ? 'next' : 'cancel';
  return g.canPrev ? 'prev' : 'cancel';
}

/** ドラッグ中の追従量。隣ページを描画できない方向へのドラッグは圧縮して「これ以上進めない」ことを示す */
export function dragFollow(
  primary: number,
  atNextEdge: boolean,
  atPrevEdge: boolean,
  writingMode: 'horizontal' | 'vertical'
): number {
  const towardNext = isForwardNext(primary, writingMode);
  if (towardNext && atNextEdge) return primary * RUBBER_BAND_FACTOR;
  if (!towardNext && atPrevEdge) return primary * RUBBER_BAND_FACTOR;
  return primary;
}
