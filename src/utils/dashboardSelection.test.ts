import { describe, it, expect } from 'vitest';
import { resolveClickSelection, isWithin, CLICK_REPEAT_TOLERANCE_PX } from './dashboardSelection';

/** 手前から奥の順。重なった3枚を上から a > b > c とする */
const STACK = ['a', 'b', 'c'];

const input = (over: Partial<Parameters<typeof resolveClickSelection>[0]> = {}) => ({
  candidates: STACK,
  selectedId: null as string | null,
  isSamePoint: false,
  didDrag: false,
  ...over
});

describe('resolveClickSelection', () => {
  it('何も無い場所を押したら選択解除', () => {
    expect(resolveClickSelection(input({ candidates: [], selectedId: 'a' }))).toBeNull();
  });

  it('別の場所を押したら一番手前のもの', () => {
    expect(resolveClickSelection(input({ selectedId: 'c' }))).toBe('a');
  });

  // 上に乗っている箱が下のクリックを全部奪ってしまうので、続けて押したら奥へ送る
  it('同じ場所を押すたびに手前から奥へ1つずつ送る', () => {
    expect(resolveClickSelection(input({ selectedId: 'a', isSamePoint: true }))).toBe('b');
    expect(resolveClickSelection(input({ selectedId: 'b', isSamePoint: true }))).toBe('c');
  });

  it('一番奥まで行ったら手前へ戻る', () => {
    expect(resolveClickSelection(input({ selectedId: 'c', isSamePoint: true }))).toBe('a');
  });

  it('選択中のものがその場所に無ければ、同じ場所でも一番手前から始める', () => {
    expect(resolveClickSelection(input({ selectedId: 'zzz', isSamePoint: true }))).toBe('a');
  });

  it('未選択なら同じ場所でも一番手前', () => {
    expect(resolveClickSelection(input({ selectedId: null, isSamePoint: true }))).toBe('a');
  });

  // 掴んで動かした直後に別の箱へ選択が飛ぶと「今動かしたもの」を見失う
  it('ドラッグの直後は巡回せず一番手前のまま', () => {
    expect(
      resolveClickSelection(input({ selectedId: 'a', isSamePoint: true, didDrag: true }))
    ).toBe('a');
  });

  it('重なりが1枚だけなら同じ場所を押しても変わらない', () => {
    expect(
      resolveClickSelection(input({ candidates: ['a'], selectedId: 'a', isSamePoint: true }))
    ).toBe('a');
  });
});

describe('isWithin', () => {
  it('直前のクリックが無ければ偽（初回は必ず一番手前から）', () => {
    expect(isWithin(null, { x: 10, y: 10 }, CLICK_REPEAT_TOLERANCE_PX)).toBe(false);
  });

  it('許容距離の内側なら真', () => {
    expect(isWithin({ x: 10, y: 10 }, { x: 13, y: 14 }, CLICK_REPEAT_TOLERANCE_PX)).toBe(true);
  });

  it('許容距離を超えたら偽', () => {
    expect(isWithin({ x: 10, y: 10 }, { x: 40, y: 10 }, CLICK_REPEAT_TOLERANCE_PX)).toBe(false);
  });
});
