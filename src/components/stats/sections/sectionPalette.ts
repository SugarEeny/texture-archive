/**
 * 金銭・健全性・タグの各節で使う「用途別」の系列色。
 *
 * `statsLabels.ts` は **作品種別 / 通信量カテゴリ**という値の集合に色を割り当てるテーブルで、
 * ここで要る「支出」「節約」「積読」「要対応」のような用途の軸を持たない
 * （かつ statsLabels.ts はこのタスクの編集対象外）。そこで同じファイルの導出規約
 * ——**完全なクラス名リテラルを書き、CSS 変数はそこから導出する**——だけをそのまま踏襲する。
 *
 * Tailwind v4 は `bg-sky-500` のような**ソース中に literal で存在する**ユーティリティのぶんしか
 * `--color-sky-500` を出力しないため、`bg-${name}` のようなテンプレート合成は使えない
 * （不変条件は sectionPalette.test.ts で機械的に固定している）。
 *
 * 色そのものは storage / statsLabels と同じ 500 番台のパレットから採り、
 * ライト（ほぼ白の地）・ダーク（ほぼ黒の地）の両方で読めるものだけを選ぶ。
 * 軸・グリッド・ツールチップは地の色に対して反転するので、こちらではなく
 * `statsLabels.ts` の `CHART_CHROME`（テーマトークン）を使うこと。
 */

interface SeriesColor {
  /** 凡例ドットや HTML のバーに当てる Tailwind ユーティリティ */
  colorClass: string;
  /** recharts の fill / stroke に渡す色値（SVG 属性はクラス名を受け付けない） */
  chartColor: string;
}

function series(colorClass: string): SeriesColor {
  return { colorClass, chartColor: `var(--color-${colorClass.replace(/^bg-/, '')})` };
}

export const SECTION_SERIES = {
  /** 支出そのもの。storage の容量バーと同じ主役色 */
  spending: series('bg-sky-500'),
  /**
   * サブスクの支払い。支出（sky）と**同じ棒に積み上げる**ので、青系のまま濃さだけ変えると
   * 境目が読めなくなる。隣り合う色相の中で節約（emerald）・積読（amber）・要対応（rose）の
   * どれとも当たらないのが violet で、ライト（ほぼ白）でもダーク（ほぼ黒）でも沈まない。
   */
  subscription: series('bg-violet-500'),
  /** セールで浮いた額。得をした量なので前向きな緑 */
  saved: series('bg-emerald-500'),
  /** 積読・未消化。責めない程度に目を引く琥珀 */
  unread: series('bg-amber-500'),
  /** 欠落・巻抜けなど手当てが要るもの */
  attention: series('bg-rose-500')
} as const;

export type SectionSeriesId = keyof typeof SECTION_SERIES;
