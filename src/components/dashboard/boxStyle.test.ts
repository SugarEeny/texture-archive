import { describe, it, expect } from 'vitest';
import type { BoxStyle } from '@/types/dashboard';
import { DEFAULT_BOX_STYLE } from '@/types/dashboard';
import { resolveBoxStyle } from './boxStyle';

/** 既定値からの差分だけを書けるようにする。BoxStyle は必須フィールドが多いため */
const box = (patch: Partial<BoxStyle> = {}): BoxStyle => ({ ...DEFAULT_BOX_STYLE, ...patch });

describe('resolveBoxStyle サーフェス', () => {
  it("surface='none' は塗りのクラスを出さない", () => {
    const { className, style } = resolveBoxStyle(box({ surface: 'none' }));
    expect(className).not.toMatch(/\bbg-/);
    expect(style.backgroundColor).toBeUndefined();
  });

  it("surface='card' は bg-card", () => {
    expect(resolveBoxStyle(box({ surface: 'card' })).className).toContain('bg-card');
  });

  it("surface='muted' は bg-muted", () => {
    expect(resolveBoxStyle(box({ surface: 'muted' })).className).toContain('bg-muted');
  });

  // bg-accent は規約上「行・リストアイテムのホバーや選択」専用で面の塗りに使わないため、
  // 強調の塗りは弱い bg-primary/10 を当てる
  it("surface='accent' は bg-primary/10（bg-accent は面の塗りに使わない）", () => {
    expect(resolveBoxStyle(box({ surface: 'accent' })).className).toContain('bg-primary/10');
  });

  it('任意色 bg を指定するとプリセットのクラスが消えて backgroundColor になる', () => {
    const { className, style } = resolveBoxStyle(box({ surface: 'card', bg: '#ff8000' }));
    expect(className).not.toContain('bg-card');
    expect(style.backgroundColor).toBe('rgb(255 128 0 / 1)');
  });

  it('bgOpacity は任意色にだけ効く（rgb(r g b / a) へ畳み込む）', () => {
    const { style } = resolveBoxStyle(box({ bg: '#0a141e', bgOpacity: 0.5 }));
    expect(style.backgroundColor).toBe('rgb(10 20 30 / 0.5)');
  });

  it('bgOpacity はプリセットには効かない（トークン側で階調が決まっているため）', () => {
    const { className, style } = resolveBoxStyle(box({ surface: 'muted', bgOpacity: 0.3 }));
    expect(className).toContain('bg-muted');
    expect(style.backgroundColor).toBeUndefined();
  });

  it('大文字の hex も解釈する', () => {
    expect(resolveBoxStyle(box({ bg: '#FFFFFF' })).style.backgroundColor).toBe(
      'rgb(255 255 255 / 1)'
    );
  });
});

describe('resolveBoxStyle 枠線', () => {
  it("border='none' は枠線のスタイルを出さない", () => {
    const { style } = resolveBoxStyle(box({ border: 'none' }));
    expect(style.borderStyle).toBeUndefined();
    expect(style.borderTopWidth).toBeUndefined();
    expect(style.borderColor).toBeUndefined();
  });

  it("border='thin' は全辺 1px", () => {
    const { style } = resolveBoxStyle(box({ border: 'thin' }));
    expect(style.borderStyle).toBe('solid');
    expect(style.borderTopWidth).toBe('1px');
    expect(style.borderRightWidth).toBe('1px');
    expect(style.borderBottomWidth).toBe('1px');
    expect(style.borderLeftWidth).toBe('1px');
  });

  it("border='thick' は全辺 2px", () => {
    const { style } = resolveBoxStyle(box({ border: 'thick' }));
    expect(style.borderTopWidth).toBe('2px');
    expect(style.borderRightWidth).toBe('2px');
    expect(style.borderBottomWidth).toBe('2px');
    expect(style.borderLeftWidth).toBe('2px');
  });

  it("border='thin' は borderSides を無視して全辺に出る", () => {
    const { style } = resolveBoxStyle(
      box({ border: 'thin', borderSides: { top: true, right: false, bottom: false, left: false } })
    );
    expect(style.borderRightWidth).toBe('1px');
  });

  it("border='custom' は true の辺だけ 1px、false の辺は 0", () => {
    const { style } = resolveBoxStyle(
      box({ border: 'custom', borderSides: { top: true, right: false, bottom: true, left: false } })
    );
    expect(style.borderTopWidth).toBe('1px');
    expect(style.borderRightWidth).toBe('0px');
    expect(style.borderBottomWidth).toBe('1px');
    expect(style.borderLeftWidth).toBe('0px');
  });

  it('borderColor 未指定なら var(--border)（border-primary は使わない）', () => {
    expect(resolveBoxStyle(box({ border: 'thin' })).style.borderColor).toBe('var(--border)');
  });

  it('borderColor 指定時はその色をそのまま使う', () => {
    const { style } = resolveBoxStyle(box({ border: 'thin', borderColor: '#123456' }));
    expect(style.borderColor).toBe('#123456');
  });

  it('枠線は Tailwind の任意値クラスを生成しない（JIT が拾えないため）', () => {
    const { className } = resolveBoxStyle(box({ border: 'thick', borderColor: '#123456' }));
    expect(className).not.toContain('[');
    expect(className).not.toMatch(/\bborder/);
  });
});

describe('resolveBoxStyle 角丸', () => {
  it.each([
    ['none', 'rounded-none'],
    ['sm', 'rounded-sm'],
    // md はプロジェクト基準の --radius-xl(10px) に合わせるため rounded-xl
    ['md', 'rounded-xl'],
    ['lg', 'rounded-2xl'],
    ['full', 'rounded-full']
  ] as const)('radius=%s → %s', (radius, expected) => {
    expect(resolveBoxStyle(box({ radius })).className).toContain(expected);
  });
});

describe('resolveBoxStyle はみ出し / 回転', () => {
  it("overflow='clip' は overflow-hidden", () => {
    expect(resolveBoxStyle(box({ overflow: 'clip' })).className).toContain('overflow-hidden');
  });

  it("overflow='scroll' は overflow-auto", () => {
    expect(resolveBoxStyle(box({ overflow: 'scroll' })).className).toContain('overflow-auto');
  });

  it('rotate=0 のときは transform を出さない（無駄な合成レイヤーを作らない）', () => {
    expect(resolveBoxStyle(box({ rotate: 0 })).style.transform).toBeUndefined();
  });

  it('rotate!=0 のときだけ rotate(Ndeg)', () => {
    expect(resolveBoxStyle(box({ rotate: -15 })).style.transform).toBe('rotate(-15deg)');
  });
});
