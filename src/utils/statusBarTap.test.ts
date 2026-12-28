import { describe, it, expect } from 'vitest';
import { shouldTreatAsStatusBarTap, type StatusBarTapInput } from './statusBarTap';

const base: StatusBarTapInput = {
  scrollY: 0,
  touching: false,
  msSinceTouchEnd: 5000,
  inputFocused: false,
  restoring: false
};

describe('shouldTreatAsStatusBarTap', () => {
  it('指が離れて十分経ってから window が 0 へ戻ったらタップとみなす', () => {
    expect(shouldTreatAsStatusBarTap(base)).toBe(true);
  });

  it('window が 0 でなければ（1px に止めたまま）タップではない', () => {
    expect(shouldTreatAsStatusBarTap({ ...base, scrollY: 1 })).toBe(false);
  });

  it('指が触れている間の 0 はヘッダーなどを引いただけなので無視する', () => {
    expect(shouldTreatAsStatusBarTap({ ...base, touching: true })).toBe(false);
  });

  // 長く取ると、はじいた直後のタップが効かない（2026-12-10 に 800ms で効かないと指摘された）
  it('指を離してから 200ms 未満の 0 は引いた操作の続きとして無視し、200ms からはタップとみなす', () => {
    expect(shouldTreatAsStatusBarTap({ ...base, msSinceTouchEnd: 199 })).toBe(false);
    expect(shouldTreatAsStatusBarTap({ ...base, msSinceTouchEnd: 200 })).toBe(true);
  });

  it('入力欄にフォーカスがある間はキーボードの出し入れなので無視する', () => {
    expect(shouldTreatAsStatusBarTap({ ...base, inputFocused: true })).toBe(false);
  });

  it('先頭へ戻している最中の 0 は二重に数えない', () => {
    expect(shouldTreatAsStatusBarTap({ ...base, restoring: true })).toBe(false);
  });
});
