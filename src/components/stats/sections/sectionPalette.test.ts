import { describe, it, expect } from 'vitest';
import { SECTION_SERIES } from './sectionPalette';

const ALL = Object.values(SECTION_SERIES);

describe('セクションの系列色', () => {
  it('chartColor は colorClass と同じパレット名の CSS 変数を指す', () => {
    // statsLabels.ts と同じ 1:1 の不変条件（Tailwind はソースにリテラルとして
    // 存在するユーティリティのぶんしか --color-* を出力しない）
    for (const entry of ALL) {
      expect(entry.chartColor).toBe(`var(--color-${entry.colorClass.replace(/^bg-/, '')})`);
    }
  });

  it('colorClass は bg- 始まりの完全なクラス名になっている', () => {
    for (const entry of ALL) {
      expect(entry.colorClass).toMatch(/^bg-[a-z]+-\d{3}$/);
    }
  });

  it('生の色リテラルを持たない', () => {
    for (const entry of ALL) {
      expect(entry.chartColor).not.toMatch(/#|rgb\(|hsl\(|oklch\(/);
    }
  });

  it('用途ごとに色が重複しない', () => {
    const colors = ALL.map((entry) => entry.chartColor);
    expect(new Set(colors).size).toBe(colors.length);
  });

  it('金銭・健全性・タグで使う用途が揃っている', () => {
    expect(Object.keys(SECTION_SERIES).sort()).toEqual(
      ['attention', 'saved', 'spending', 'subscription', 'unread'].sort()
    );
  });

  it('購入とサブスクは別の色になっている', () => {
    // 支出グラフで 2 系列を積み上げるため、この 2 つだけは特に取り違えられない色にする
    expect(SECTION_SERIES.subscription.chartColor).not.toBe(SECTION_SERIES.spending.chartColor);
  });
});
