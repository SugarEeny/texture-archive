import { describe, it, expect } from 'vitest';
import { dragFollow, resolveSwipe } from './swipeCommit';

/** 画面幅 1000px。コミット閾値は 300px（30%）または 0.5px/ms。既定は横書き */
const base = {
  cross: 0,
  elapsedMs: 1000,
  extent: 1000,
  writingMode: 'horizontal' as const,
  canNext: true,
  canPrev: true
};

describe('resolveSwipe', () => {
  it('ほとんど動いていなければタップ', () => {
    expect(resolveSwipe({ ...base, primary: -5 })).toBe('tap');
    expect(resolveSwipe({ ...base, primary: 0, cross: 9 })).toBe('tap');
  });

  it('横書き: 左へ画面幅の30%以上ドラッグしたら次ページ', () => {
    expect(resolveSwipe({ ...base, primary: -300 })).toBe('next');
  });

  it('横書き: 右へ画面幅の30%以上ドラッグしたら前ページ', () => {
    expect(resolveSwipe({ ...base, primary: 300 })).toBe('prev');
  });

  it('30%に届かなければ戻す', () => {
    expect(resolveSwipe({ ...base, primary: -299 })).toBe('cancel');
  });

  it('速いフリックなら短い距離でもコミットする', () => {
    // 60px を 100ms = 0.6px/ms（距離では足りないが速度で成立）
    expect(resolveSwipe({ ...base, primary: -60, elapsedMs: 100 })).toBe('next');
  });

  it('遅ければ同じ距離でも戻す', () => {
    expect(resolveSwipe({ ...base, primary: -60, elapsedMs: 1000 })).toBe('cancel');
  });

  it('縦方向が支配的なドラッグ（スクロール意図）は戻す', () => {
    expect(resolveSwipe({ ...base, primary: -300, cross: 400 })).toBe('cancel');
  });

  it('横書き: 次ページが無ければコミットしない（文書の末尾）', () => {
    expect(resolveSwipe({ ...base, primary: -400, canNext: false })).toBe('cancel');
  });

  it('横書き: 前ページが無ければコミットしない（文書の先頭）', () => {
    expect(resolveSwipe({ ...base, primary: 400, canPrev: false })).toBe('cancel');
  });

  it('経過0msでもゼロ除算にならない', () => {
    expect(resolveSwipe({ ...base, primary: -400, elapsedMs: 0 })).toBe('next');
  });

  // 縦書き(vertical-rl)は右→左に読み進むため、横書きとは逆に「右スワイプ = 次」
  const vertical = { ...base, writingMode: 'vertical' as const };

  it('縦書き: 右へ画面幅の30%以上ドラッグしたら次ページ', () => {
    expect(resolveSwipe({ ...vertical, primary: 300 })).toBe('next');
  });

  it('縦書き: 左へ画面幅の30%以上ドラッグしたら前ページ', () => {
    expect(resolveSwipe({ ...vertical, primary: -300 })).toBe('prev');
  });

  it('縦書き: 次ページが無ければコミットしない（文書の末尾）', () => {
    expect(resolveSwipe({ ...vertical, primary: 400, canNext: false })).toBe('cancel');
  });

  it('縦書き: 前ページが無ければコミットしない（文書の先頭）', () => {
    expect(resolveSwipe({ ...vertical, primary: -400, canPrev: false })).toBe('cancel');
  });
});

describe('dragFollow', () => {
  it('隣ページがあれば指にそのまま追従する', () => {
    expect(dragFollow(-120, false, false, 'horizontal')).toBe(-120);
    expect(dragFollow(120, false, false, 'horizontal')).toBe(120);
  });

  it('横書き: 次ページ側（左）の端では圧縮する（ラバーバンド）', () => {
    expect(dragFollow(-120, true, false, 'horizontal')).toBe(-36);
    // 前ページ方向へのドラッグは圧縮しない
    expect(dragFollow(120, true, false, 'horizontal')).toBe(120);
  });

  it('横書き: 前ページ側（右）の端では圧縮する', () => {
    expect(dragFollow(120, false, true, 'horizontal')).toBe(36);
    expect(dragFollow(-120, false, true, 'horizontal')).toBe(-120);
  });

  it('縦書き: 次ページ側（右）の端では圧縮する', () => {
    // 縦書きは右が次ページ方向
    expect(dragFollow(120, true, false, 'vertical')).toBe(36);
    expect(dragFollow(-120, true, false, 'vertical')).toBe(-120);
  });

  it('縦書き: 前ページ側（左）の端では圧縮する', () => {
    expect(dragFollow(-120, false, true, 'vertical')).toBe(-36);
    expect(dragFollow(120, false, true, 'vertical')).toBe(120);
  });
});
