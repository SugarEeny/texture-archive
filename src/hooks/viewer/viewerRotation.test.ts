import { describe, it, expect } from 'vitest';
import { toLocalPoint, toLocalDelta } from './viewerRotation';

/** iPhone 15 Pro 相当の画面サイズ（縦ロック時）で使う DOMRect モック */
const SCREEN_W = 390;
const SCREEN_H = 844;

function makeRect(left = 0, top = 0, width = SCREEN_W, height = SCREEN_H): DOMRect {
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    toJSON: () => ({})
  } as DOMRect;
}

describe('toLocalPoint (rotation=0)', () => {
  const rect = makeRect();

  it('画面座標をそのまま返す（恒等変換）', () => {
    expect(toLocalPoint(195, 422, rect, 0)).toEqual({
      x: 195,
      y: 422,
      width: SCREEN_W,
      height: SCREEN_H
    });
  });

  it('左端タップ', () => {
    expect(toLocalPoint(0, 422, rect, 0)).toEqual({
      x: 0,
      y: 422,
      width: SCREEN_W,
      height: SCREEN_H
    });
  });

  it('右端タップ', () => {
    expect(toLocalPoint(SCREEN_W, 422, rect, 0)).toEqual({
      x: SCREEN_W,
      y: 422,
      width: SCREEN_W,
      height: SCREEN_H
    });
  });

  it('rect.left / rect.top をオフセットとして差し引く', () => {
    const r = makeRect(10, 20);
    expect(toLocalPoint(15, 30, r, 0)).toEqual({ x: 5, y: 10, width: SCREEN_W, height: SCREEN_H });
  });
});

describe('toLocalPoint (rotation=90, transform: translateX(100vw) rotate(90deg))', () => {
  // 回転後のビジュアル bounding box は画面いっぱい = {left:0, top:0, width:W, height:H}
  // 要素ローカル幅 = H (screen height), 高さ = W (screen width)
  const rect = makeRect();
  const logW = SCREEN_H; // 要素ローカル幅
  const logH = SCREEN_W; // 要素ローカル高さ

  it('画面中央 → 要素中央', () => {
    const res = toLocalPoint(195, 422, rect, 90);
    expect(res.x).toBe(422); // ex = sy
    expect(res.y).toBe(195); // ey = W - sx = 390 - 195 = 195
    expect(res.width).toBe(logW);
    expect(res.height).toBe(logH);
  });

  it('画面上端中央 → 要素左端（タップ=leftゾーン）', () => {
    const res = toLocalPoint(195, 0, rect, 90);
    expect(res.x).toBe(0); // ex = sy = 0
    expect(res.y).toBe(195); // ey = 390 - 195
    expect(res.width).toBe(logW);
    expect(res.height).toBe(logH);
  });

  it('画面下端中央 → 要素右端（タップ=rightゾーン）', () => {
    const res = toLocalPoint(195, SCREEN_H, rect, 90);
    expect(res.x).toBe(SCREEN_H); // ex = sy = H = 844
    expect(res.y).toBe(195);
    expect(res.width).toBe(logW);
    expect(res.height).toBe(logH);
  });

  it('画面左端中央 → 要素右端（y = W）', () => {
    const res = toLocalPoint(0, 422, rect, 90);
    expect(res.x).toBe(422);
    expect(res.y).toBe(SCREEN_W); // ey = W - 0 = 390
  });

  it('画面右端中央 → 要素左端（y = 0）', () => {
    const res = toLocalPoint(SCREEN_W, 422, rect, 90);
    expect(res.x).toBe(422);
    expect(res.y).toBe(0); // ey = W - W = 0
  });
});

describe('toLocalDelta (rotation=0)', () => {
  it('デルタをそのまま返す（恒等変換）', () => {
    expect(toLocalDelta(10, -20, 0)).toEqual({ dx: 10, dy: -20 });
    expect(toLocalDelta(0, 0, 0)).toEqual({ dx: 0, dy: 0 });
  });
});

describe('toLocalDelta (rotation=90)', () => {
  it('上方向スワイプ(dsy<0) → 要素左(dx<0)方向 = nextページ相当', () => {
    // ユーザーが上にスワイプ → 要素X方向に負のデルタ → slideGestures で next
    expect(toLocalDelta(0, -100, 90)).toEqual({ dx: -100, dy: 0 });
  });

  it('下方向スワイプ(dsy>0) → 要素右(dx>0)方向 = prevページ相当', () => {
    expect(toLocalDelta(0, 100, 90)).toEqual({ dx: 100, dy: 0 });
  });

  it('右方向スワイプ(dsx>0) → 要素上(dy<0)方向', () => {
    expect(toLocalDelta(100, 0, 90)).toEqual({ dx: 0, dy: -100 });
  });

  it('左方向スワイプ(dsx<0) → 要素下(dy>0)方向', () => {
    expect(toLocalDelta(-100, 0, 90)).toEqual({ dx: 0, dy: 100 });
  });

  it('斜めのデルタが正しく変換される', () => {
    expect(toLocalDelta(30, -50, 90)).toEqual({ dx: -50, dy: -30 });
  });
});
