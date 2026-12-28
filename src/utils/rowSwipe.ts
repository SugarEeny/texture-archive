/**
 * 責務: 行の左スワイプでボタン列を出す操作の純粋判定（軸の確定・見える幅・離した時の結果）。
 * 利用元: useRowSwipe（SwipeActionRow 経由で作品追加 / 編集画面のファイル行）
 * 依存: tabSwipe（速度・ラバーバンドの定数）/ viewer/gestureCore（TAP_THRESHOLD）
 * 注意: 感触をタブのスワイプとそろえるため定数は import して使う（写さない）。
 *       velocityX は符号付き（px/ms。左向きが負）。rowWidth 0（jsdom）では引ききりしない。
 */
import { TAP_THRESHOLD } from '../hooks/viewer/gestureCore';
import { TAB_SWIPE_RUBBER_BAND, TAB_SWIPE_VELOCITY } from './tabSwipe';

/** 操作ボタン 1 個の幅（px） */
export const ROW_SWIPE_ACTION_WIDTH = 44;
/** 行幅に対するこの割合以上まで引いて離すと引ききり（先頭ボタンの実行） */
export const ROW_SWIPE_FULL_RATIO = 0.6;

export type RowSwipeAxis = 'x' | 'y';
export type RowSwipeResult = 'open' | 'close' | 'fullSwipe';

/** 開始からの移動量で軸を確定する。どちらもしきい値以下なら保留（null） */
export function resolveRowSwipeAxis(dx: number, dy: number): RowSwipeAxis | null {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax <= TAP_THRESHOLD && ay <= TAP_THRESHOLD) return null;
  return ax > ay ? 'x' : 'y';
}

export interface RowSwipeWidthInput {
  /** ドラッグ開始時のボタン列の幅（閉 = 0 / 開 = actionsWidth） */
  startWidth: number;
  dx: number;
  actionsWidth: number;
  fullSwipeEnabled: boolean;
  rowWidth: number;
}

/** ドラッグ中のボタン列の見える幅 */
export function rowSwipeVisibleWidth(input: RowSwipeWidthInput): number {
  const { startWidth, dx, actionsWidth, fullSwipeEnabled, rowWidth } = input;
  const raw = Math.max(0, startWidth - dx);
  if (fullSwipeEnabled) return rowWidth > 0 ? Math.min(raw, rowWidth) : raw;
  if (raw <= actionsWidth) return raw;
  return actionsWidth + (raw - actionsWidth) * TAB_SWIPE_RUBBER_BAND;
}

export interface RowSwipeReleaseInput {
  /** 離した時のボタン列の幅 */
  width: number;
  /** 符号付き速度（px/ms。左向きが負） */
  velocityX: number;
  actionsWidth: number;
  fullSwipeEnabled: boolean;
  rowWidth: number;
}

/** 離した時の結果 */
export function resolveRowSwipeRelease(input: RowSwipeReleaseInput): RowSwipeResult {
  const { width, velocityX, actionsWidth, fullSwipeEnabled, rowWidth } = input;
  if (actionsWidth <= 0) return 'close';
  if (fullSwipeEnabled && rowWidth > 0 && width >= rowWidth * ROW_SWIPE_FULL_RATIO) {
    return 'fullSwipe';
  }
  if (velocityX < -TAB_SWIPE_VELOCITY) return 'open';
  if (velocityX > TAB_SWIPE_VELOCITY) return 'close';
  return width >= actionsWidth / 2 ? 'open' : 'close';
}
