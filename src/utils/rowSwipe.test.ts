import { describe, expect, it } from 'vitest';
import { TAB_SWIPE_RUBBER_BAND, TAB_SWIPE_VELOCITY } from './tabSwipe';
import { TAP_THRESHOLD } from '../hooks/viewer/gestureCore';
import {
  ROW_SWIPE_ACTION_WIDTH,
  ROW_SWIPE_FULL_RATIO,
  resolveRowSwipeAxis,
  resolveRowSwipeRelease,
  rowSwipeVisibleWidth
} from './rowSwipe';

describe('定数', () => {
  it('ボタン 1 個 44px・引ききり割合 0.6', () => {
    expect(ROW_SWIPE_ACTION_WIDTH).toBe(44);
    expect(ROW_SWIPE_FULL_RATIO).toBe(0.6);
  });
});

describe('resolveRowSwipeAxis', () => {
  it('しきい値以下は保留', () => {
    expect(resolveRowSwipeAxis(0, 0)).toBeNull();
    expect(resolveRowSwipeAxis(TAP_THRESHOLD, -TAP_THRESHOLD)).toBeNull();
  });
  it('しきい値を超えたら大きい軸', () => {
    expect(resolveRowSwipeAxis(TAP_THRESHOLD + 1, 3)).toBe('x');
    expect(resolveRowSwipeAxis(-20, 5)).toBe('x');
    expect(resolveRowSwipeAxis(3, TAP_THRESHOLD + 1)).toBe('y');
  });
  it('同値は y', () => {
    expect(resolveRowSwipeAxis(15, 15)).toBe('y');
  });
});

describe('rowSwipeVisibleWidth', () => {
  const base = { actionsWidth: 88, fullSwipeEnabled: false, rowWidth: 400 };
  it('左ドラッグで増える', () => {
    expect(rowSwipeVisibleWidth({ ...base, startWidth: 0, dx: -30 })).toBe(30);
    expect(rowSwipeVisibleWidth({ ...base, startWidth: 88, dx: 20 })).toBe(68);
  });
  it('0 未満にしない', () => {
    expect(rowSwipeVisibleWidth({ ...base, startWidth: 0, dx: 50 })).toBe(0);
  });
  it('引ききり無効は全幅超過分にラバーバンド', () => {
    expect(rowSwipeVisibleWidth({ ...base, startWidth: 0, dx: -88 })).toBe(88);
    expect(rowSwipeVisibleWidth({ ...base, startWidth: 0, dx: -188 })).toBeCloseTo(
      88 + 100 * TAB_SWIPE_RUBBER_BAND
    );
  });
  it('引ききり有効は行幅まで追従して頭打ち', () => {
    const o = { ...base, fullSwipeEnabled: true };
    expect(rowSwipeVisibleWidth({ ...o, startWidth: 0, dx: -300 })).toBe(300);
    expect(rowSwipeVisibleWidth({ ...o, startWidth: 0, dx: -500 })).toBe(400);
  });
});

describe('resolveRowSwipeRelease', () => {
  const base = { actionsWidth: 88, fullSwipeEnabled: false, rowWidth: 400, velocityX: 0 };
  it('半分ちょうどで open・未満で close', () => {
    expect(resolveRowSwipeRelease({ ...base, width: 44 })).toBe('open');
    expect(resolveRowSwipeRelease({ ...base, width: 43 })).toBe('close');
  });
  it('速い左フリックは open・速い右フリックは close', () => {
    const v = TAB_SWIPE_VELOCITY + 0.1;
    expect(resolveRowSwipeRelease({ ...base, width: 5, velocityX: -v })).toBe('open');
    expect(resolveRowSwipeRelease({ ...base, width: 80, velocityX: v })).toBe('close');
  });
  it('速度がちょうど閾値なら速いとみなさない', () => {
    expect(resolveRowSwipeRelease({ ...base, width: 5, velocityX: -TAB_SWIPE_VELOCITY })).toBe(
      'close'
    );
  });
  it('引ききり有効で行幅 × 0.6 以上は fullSwipe', () => {
    const o = { ...base, fullSwipeEnabled: true };
    expect(resolveRowSwipeRelease({ ...o, width: 400 * ROW_SWIPE_FULL_RATIO })).toBe('fullSwipe');
    expect(resolveRowSwipeRelease({ ...o, width: 400 * ROW_SWIPE_FULL_RATIO - 1 })).toBe('open');
  });
  it('引ききり無効なら fullSwipe にならない', () => {
    expect(resolveRowSwipeRelease({ ...base, width: 390 })).toBe('open');
  });
  it('行幅 0 では fullSwipe にならない', () => {
    expect(
      resolveRowSwipeRelease({ ...base, fullSwipeEnabled: true, rowWidth: 0, width: 100 })
    ).toBe('open');
  });
  it('actionsWidth 0 なら常に close', () => {
    expect(resolveRowSwipeRelease({ ...base, actionsWidth: 0, width: 50, velocityX: -1 })).toBe(
      'close'
    );
  });
});
