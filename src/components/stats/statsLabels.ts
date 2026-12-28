/**
 * 統計ページの色と表示名の宣言テーブル。
 * `storage/storageLabels.ts` と同じ形（1 行足せば凡例・バー・チャートに反映される）だが、
 * recharts へ渡すための **生の色値** を追加で持つ点だけが違う。
 *
 * ## なぜ colorClass と chartColor の 2 本が要るか
 * recharts の `fill` / `stroke` は SVG の属性値なので Tailwind のクラス名を受け付けず、
 * CSS の色値を要求する。一方で凡例のドットは通常どおりクラスで塗りたい。
 *
 * ## チャート用の色値をどう解決したか（実測して決めた）
 * Tailwind v4.2 のパレットは **実行時 CSS 変数として公開される**。ただし出力されるのは
 * 「実際に生成されたユーティリティが参照しているぶんだけ」で、
 * `.bg-sky-500 { background-color: var(--color-sky-500) }` と `--color-sky-500` の定義が
 * セットで出る。候補を `bg-sky-500` だけに絞ってプロジェクトの `src/index.css` を
 * コンパイルすると `--color-teal-500` は出力されないことを確認済み。
 *
 * → そこで **`colorClass` に完全なクラス名リテラルを書き、`chartColor` はそこから導出する**。
 *   こうすると「チャートで使う色は必ず同名のユーティリティがソースに存在する」が構造的に
 *   保証され、Tailwind のツリーシェイクで変数が消える事故が起きない
 *   （`bg-${name}` のようなテンプレート合成はスキャナが拾えないので禁止。statsLabels.test.ts で固定）。
 *
 * `getComputedStyle` で解決した値を JS 側へ取り込む方法は採らない。テーマ切り替えのたびに
 * 再取得が要る／初回描画で空になる／jsdom で検証できない、の 3 点で割に合わない。
 * `var()` のまま SVG 属性へ渡せば解決はブラウザのカスケードに委ねられ、
 * `.dark` 側でトークンを差し替えれば JS を一切通さずチャートも追従する。
 *
 * ## パレット
 * storage（sky / violet / amber / emerald / rose / slate）を基準に、系列数が足りないぶんだけ
 * cyan / fuchsia / lime / orange を足す。いずれも 500 番台で、明度がライトの地（ほぼ白）と
 * ダークの地（ほぼ黒）の中間にあるため両テーマで判別できる。
 */

/** 宣言側。色は完全なクラス名リテラルで書く（テンプレート合成は不可） */
interface StatsLabelSource {
  label: string;
  description: string;
  colorClass: string;
}

export interface StatsLabel extends StatsLabelSource {
  /** recharts の fill / stroke に渡す色値。colorClass と同じパレットを指す */
  chartColor: string;
}

/** `bg-sky-500` → `var(--color-sky-500)` */
function withChartColor(source: StatsLabelSource): StatsLabel {
  return { ...source, chartColor: `var(--color-${source.colorClass.replace(/^bg-/, '')})` };
}

function buildTable<T extends string>(sources: Record<T, StatsLabelSource>): Record<T, StatsLabel> {
  const entries = Object.entries(sources) as [T, StatsLabelSource][];
  return Object.fromEntries(entries.map(([id, source]) => [id, withChartColor(source)])) as Record<
    T,
    StatsLabel
  >;
}

/** 作品種別（prisma/seed.ts の ContentType と同じ id / 表示名） */
export const CONTENT_TYPE_LABELS = buildTable({
  manga: { label: '漫画', description: '', colorClass: 'bg-sky-500' },
  cg: { label: 'CG集', description: '', colorClass: 'bg-violet-500' },
  image: { label: '画像', description: '', colorClass: 'bg-emerald-500' },
  novel: { label: '小説', description: '', colorClass: 'bg-amber-500' },
  video: { label: '動画', description: '', colorClass: 'bg-rose-500' },
  audio: { label: 'オーディオ', description: '', colorClass: 'bg-cyan-500' },
  voice: { label: '音声作品', description: '', colorClass: 'bg-fuchsia-500' },
  files: { label: 'その他ファイル', description: '', colorClass: 'bg-slate-400' },
  article: { label: '記事', description: '', colorClass: 'bg-orange-500' }
});

/**
 * 通信量カテゴリ（server/helpers/stats/transferCategory.ts の TRANSFER_CATEGORIES）。
 * 作品種別と意味が重なる video / audio は同じ色にして、ページをまたいでも読み替えずに済むようにする。
 */
export const TRANSFER_LABELS = buildTable({
  video: { label: '動画', description: '本編・HLS・フレーム画像', colorClass: 'bg-rose-500' },
  audio: { label: '音声', description: '音声ファイルの配信', colorClass: 'bg-cyan-500' },
  page: { label: 'ページ画像', description: 'ビューアーが読むページ', colorClass: 'bg-sky-500' },
  thumbnail: {
    label: 'サムネイル',
    description: '一覧のサムネイルとアイコン',
    colorClass: 'bg-violet-500'
  },
  document: { label: '文章', description: 'epub / txt の本文', colorClass: 'bg-amber-500' },
  download: {
    label: 'ダウンロード',
    description: '作品ファイルの持ち出し',
    colorClass: 'bg-emerald-500'
  },
  upload: { label: 'アップロード', description: '取り込み時の受信', colorClass: 'bg-orange-500' },
  api: { label: 'API・その他', description: 'メタデータのやり取り', colorClass: 'bg-slate-400' }
});

const CONTENT_TYPE_FALLBACK = withChartColor({
  label: '不明',
  description: '',
  colorClass: 'bg-slate-400'
});

const TRANSFER_FALLBACK = withChartColor({
  label: 'その他',
  description: '',
  colorClass: 'bg-slate-400'
});

export function contentTypeStatsLabel(id: string): StatsLabel {
  return CONTENT_TYPE_LABELS[id as keyof typeof CONTENT_TYPE_LABELS] ?? CONTENT_TYPE_FALLBACK;
}

export function transferStatsLabel(id: string): StatsLabel {
  return TRANSFER_LABELS[id as keyof typeof TRANSFER_LABELS] ?? TRANSFER_FALLBACK;
}

/**
 * 軸・グリッド・ツールチップの色。**系列色と違いテーマトークンを使う**。
 * これらは地の色に対して明暗が反転するので、単一値のパレットでは片方のテーマで沈む。
 * `src/index.css` の `:root` と `.dark` の**両方**に定義があるトークンだけを選ぶこと
 * （許可リストは statsLabels.test.ts の THEME_AWARE_TOKENS で固定している）。
 */
export const CHART_CHROME = {
  axis: 'var(--muted-foreground)',
  grid: 'var(--border)',
  tooltipBg: 'var(--card)',
  tooltipBorder: 'var(--border)',
  tooltipText: 'var(--card-foreground)'
} as const;
