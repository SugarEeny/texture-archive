import { describe, it, expect } from 'vitest';
import { shouldShowBottomNav, type BottomNavVisibilityInput } from './bottomNavVisibility';

/** 一覧など通常ページをタッチ端末で見ている状態 */
const base: BottomNavVisibilityInput = {
  isTouchSurface: true,
  isViewerView: false
};

describe('shouldShowBottomNav', () => {
  it('タッチ端末の通常ページでは表示する', () => {
    expect(shouldShowBottomNav(base)).toBe(true);
  });

  it('マウス端末・広い画面では表示しない', () => {
    expect(shouldShowBottomNav({ ...base, isTouchSurface: false })).toBe(false);
  });

  it('ビューアーでは表示しない', () => {
    expect(shouldShowBottomNav({ ...base, isViewerView: true })).toBe(false);
  });

  // ダッシュボードも通常ページと同じ扱いになった（ヘッダー常時表示 + 全画面表示モード）ので、
  // かつて存在したオートハイド連動の分岐は無い
  it('ダッシュボードでも通常ページと同じく表示する', () => {
    expect(shouldShowBottomNav(base)).toBe(true);
  });
});
