/**
 * recharts の動的ロード。`pdfClient.ts` / `zipEntry.ts` と同じ「重量ライブラリは動的 import +
 * モジュールレベル Promise キャッシュ」の型に従う。
 *
 * recharts は gzip で約 100KB あり、`.claude/rules/react-performance.md` が挙げる重量級
 * （zip.js 59KB / pdf.js 127KB / hls.js 163KB）のレンジに入る。統計ページは `route.lazy` の
 * 内側にあるので entry チャンクには乗らないが、**ページシェルを先に描いてから重量物を後追いする**
 * ために静的 import はしない。
 *
 * 型は `import type` で取るのでビルド時の実体参照は起きない。
 */
import type * as RechartsType from 'recharts';

export type Recharts = typeof RechartsType;

let rechartsPromise: Promise<Recharts> | null = null;

/** recharts を読み込む。同時に何度呼んでも実際の import は1回に束ねる */
export function loadRecharts(): Promise<Recharts> {
  if (!rechartsPromise) {
    rechartsPromise = import('recharts').then((m) => m as Recharts);
  }
  return rechartsPromise;
}

/** テスト専用。モジュールレベルキャッシュを捨てる（消費側テストの beforeEach でも呼ぶ） */
export function resetRechartsForTest(): void {
  rechartsPromise = null;
}
