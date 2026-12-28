import { describe, it, expect } from 'vitest';
import {
  CHART_CHROME,
  CONTENT_TYPE_LABELS,
  TRANSFER_LABELS,
  contentTypeStatsLabel,
  transferStatsLabel
} from './statsLabels';
import type { StatsLabel } from './statsLabels';

const ALL: StatsLabel[] = [
  ...Object.values(CONTENT_TYPE_LABELS),
  ...Object.values(TRANSFER_LABELS)
];

/**
 * `src/index.css` の `:root` と `.dark` の**両方**で定義されているトークン。
 * 片方にしか無いトークンを軸やツールチップに使うと、そのテーマだけ色が沈む。
 * （フロントの tsconfig は node の型を持たないので index.css を読んでの照合はできない。
 *   ここを更新するときは index.css の `:root` / `.dark` 両ブロックを目視で確認する）
 */
const THEME_AWARE_TOKENS = [
  '--background',
  '--foreground',
  '--card',
  '--card-foreground',
  '--popover',
  '--popover-foreground',
  '--primary',
  '--primary-foreground',
  '--secondary',
  '--secondary-foreground',
  '--muted',
  '--muted-foreground',
  '--accent',
  '--accent-foreground',
  '--destructive',
  '--border',
  '--input',
  '--ring'
];

describe('統計の表示定義', () => {
  it('コンテンツ種別を全て網羅する', () => {
    expect(Object.keys(CONTENT_TYPE_LABELS).sort()).toEqual(
      ['article', 'audio', 'cg', 'files', 'image', 'manga', 'novel', 'video', 'voice'].sort()
    );
  });

  it('通信量カテゴリを全て網羅する', () => {
    // server/helpers/stats/transferCategory.ts の TRANSFER_CATEGORIES と同じ集合
    expect(Object.keys(TRANSFER_LABELS).sort()).toEqual(
      ['api', 'audio', 'document', 'download', 'page', 'thumbnail', 'upload', 'video'].sort()
    );
  });

  it('未知の id はフォールバックを返す', () => {
    expect(contentTypeStatsLabel('unknown-type').label).toBe('不明');
    expect(transferStatsLabel('unknown-category').label).toBe('その他');
  });

  it('同じチャートに並ぶ色は重複しない', () => {
    for (const table of [CONTENT_TYPE_LABELS, TRANSFER_LABELS]) {
      const colors = Object.values(table).map((entry) => entry.chartColor);
      expect(new Set(colors).size).toBe(colors.length);
    }
  });
});

describe('チャート用の色値', () => {
  /**
   * Tailwind v4 はパレットの CSS 変数を **実際に使われたユーティリティのぶんだけ** 出力する
   * （検証: `bg-sky-500` だけを候補に与えると `--color-sky-500` は出るが `--color-teal-500`
   * は出ない）。つまり `var(--color-X)` が解決するのは、同じパレット名の `bg-X` が
   * ソース中にリテラルとして存在するときだけ。この 1:1 を機械で固定する。
   */
  it('chartColor は colorClass と同じパレット名の CSS 変数を指す', () => {
    for (const entry of ALL) {
      const palette = entry.colorClass.replace(/^bg-/, '');
      expect(entry.chartColor).toBe(`var(--color-${palette})`);
    }
  });

  it('colorClass は bg- 始まりの完全なクラス名になっている', () => {
    // Tailwind のスキャナは `bg-${name}` のような合成を候補にできないので、
    // 宣言テーブル側には常にクラス名がそのまま書かれていなければならない
    for (const entry of ALL) {
      expect(entry.colorClass).toMatch(/^bg-[a-z]+-\d{3}$/);
    }
  });

  it('生の色リテラルを持たない', () => {
    // ハードコード色はライト/ダークのどちらかで必ず破綻する（frontend-conventions.md）
    for (const entry of ALL) {
      expect(entry.chartColor).not.toMatch(/#|rgb\(|hsl\(|oklch\(/);
    }
  });
});

describe('チャートの軸・枠の色', () => {
  it('軸・グリッド・ツールチップの色は CSS 変数を参照する', () => {
    for (const value of Object.values(CHART_CHROME)) {
      expect(value).toMatch(/^var\(--[a-z-]+\)$/);
    }
  });

  /**
   * ライト/ダーク双方で破綻しないことの担保。
   * chrome 系の色は `.dark` で再定義されるトークンだけを使う — パレット（`--color-*`）は
   * 単一値なので、地の色に対して明暗が反転する軸線やツールチップ面には使えない。
   */
  it('参照するトークンはテーマで再定義されるものだけ', () => {
    for (const value of Object.values(CHART_CHROME)) {
      const token = value.slice('var('.length, -1);
      expect(THEME_AWARE_TOKENS, `${token} はテーマ追従トークンではない`).toContain(token);
    }
  });

  it('系列色はテーマトークンを使わない', () => {
    // 系列はパレット（単一値）で塗る。地の色に依存しない 500 番台なので両テーマで読める
    for (const entry of ALL) {
      const token = entry.chartColor.slice('var('.length, -1);
      expect(THEME_AWARE_TOKENS).not.toContain(token);
    }
  });
});
