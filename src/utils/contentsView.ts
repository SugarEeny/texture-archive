import type { ContentsViewSettings } from '../types/contentsView';

/** グリッドの列間 gap（px）。`.ta-content-grid` の gap と一致させること。card 表示専用（tile は gapPx がユーザー設定） */
export const CONTENTS_VIEW_GAP_PX = 16;

/** 角丸の段階 → px。設定 UI は なし/小/中/大 の4段で見せる */
export const TILE_RADIUS_PX = { none: 0, sm: 4, md: 8, lg: 16 } as const;

/**
 * 取得前に使う出荷時デフォルト。server/helpers/appSettings/defaults.ts の contentsView と同値。
 * 型はサーバーの Zod スキーマ由来なので、スキーマの形が変われば tsc が落ちる。
 */
export const DEFAULT_CONTENTS_VIEW: ContentsViewSettings = {
  viewMode: 'card',
  mode: 'columns',
  columns: { sp: 1, tb: 2, pc: 3 },
  width: { basis: 'min', px: 280 },
  thumbnailFit: 'cover',
  thumbnailPosition: 'center',
  tile: {
    mode: 'columns',
    columns: { sp: 3, tb: 4, pc: 6 },
    width: { basis: 'min', px: 160 },
    gapPx: 8,
    radius: 'md',
    showTitle: true,
    showBadge: true
  }
};

/** ビューポート幅のティア境界。Tailwind の sm / lg と一致し、`.ta-content-grid` のメディアクエリと対になる */
export const TIER_BREAKPOINTS = { tb: 640, pc: 1024 } as const;

export type ContentsViewTier = 'sp' | 'tb' | 'pc';

/** ティアの日本語表示名。設定画面・ドロワーの列数見出しと実寸プレビューで共用 */
export const CONTENTS_VIEW_TIER_LABELS: Record<ContentsViewTier, string> = {
  sp: 'スマホ',
  tb: 'タブレット',
  pc: 'PC'
};

/**
 * `src/index.css` の `.ta-content-grid` / `.ta-thumb-fit` / `.ta-tile-radius` /
 * `.ta-view-outer-pad` が参照する CSS 変数。`el.style.setProperty()` で直接書き込むため
 * （useContentsViewVars 参照）、React の style prop 用の CSSProperties 交差は不要
 */
export type ContentsViewVars = Record<
  | '--ta-cols-sp'
  | '--ta-cols-tb'
  | '--ta-cols-pc'
  | '--ta-view-gap'
  | '--ta-view-outer-pad'
  | '--ta-thumb-fit'
  | '--ta-thumb-position'
  | '--ta-tile-radius',
  string
>;

/** カード / タイルで共通のサイズ設定の形（列数モード or 幅モード）。resolveSizeConfig が表示形式ごとに選ぶ */
export type ContentsViewSize = Pick<ContentsViewSettings, 'mode' | 'columns' | 'width'>;

/** いま効いているサイズ設定。tile は自前の tile.* を、それ以外はトップレベルを使う（余剰プロパティを持たせない） */
export function resolveSizeConfig(config: ContentsViewSettings): ContentsViewSize {
  const { mode, columns, width } = config.viewMode === 'tile' ? config.tile : config;
  return { mode, columns, width };
}

/** いま効いているグリッド gap（px）。幅モードの列数算出とも共有する */
export function resolveEffectiveGapPx(config: ContentsViewSettings): number {
  if (config.viewMode === 'tile') return config.tile.gapPx;
  return config.viewMode === 'card' ? CONTENTS_VIEW_GAP_PX : 0;
}

/**
 * タイル表示のときにグリッドルート自身へ適用する外周余白（px）。
 * タイル間の余白（tile.gapPx）と揃えることで、外周とタイル同士の隙間が均一に見えるようにする。
 * card/list/compact は 0（ページ側 ContentsPage.tsx が持つ固定 1.25rem のままにする。見た目を
 * 変えないため）。`.ta-view-outer-pad`（index.css）が実際のパディングを解決する。
 */
function resolveOuterPadPx(config: ContentsViewSettings): number {
  return config.viewMode === 'tile' ? config.tile.gapPx : 0;
}

/**
 * 幅モードの列数を求める。カード実幅は `(W - (n-1)*gap) / n`。
 *
 * - `min`: カード幅が px を下回らない範囲で**最大**の列数 → 収まる個数なので floor
 * - `max`: カード幅が px を超えない範囲で**最小**の列数 → 超過を解消する個数なので ceil
 *
 * どちらも 1 列を下回らない（コンテナが指定幅より狭い場合でも 1 列は出す）。
 */
export function resolveColumnCount(
  containerWidth: number,
  basis: 'min' | 'max',
  px: number,
  gap: number
): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return 1;
  const raw = (containerWidth + gap) / (px + gap);
  const n = basis === 'min' ? Math.floor(raw) : Math.ceil(raw);
  return Math.max(1, n);
}

/**
 * 2 つの設定が同じ内容かを判定する。
 * ドロワーの下書きは毎回オブジェクトを作り直すため、未保存差分の判定に参照比較は使えない。
 */
export function isSameView(a: ContentsViewSettings, b: ContentsViewSettings): boolean {
  return (
    a.viewMode === b.viewMode &&
    a.mode === b.mode &&
    a.columns.sp === b.columns.sp &&
    a.columns.tb === b.columns.tb &&
    a.columns.pc === b.columns.pc &&
    a.width.basis === b.width.basis &&
    a.width.px === b.width.px &&
    a.thumbnailFit === b.thumbnailFit &&
    a.thumbnailPosition === b.thumbnailPosition &&
    a.tile.mode === b.tile.mode &&
    a.tile.columns.sp === b.tile.columns.sp &&
    a.tile.columns.tb === b.tile.columns.tb &&
    a.tile.columns.pc === b.tile.columns.pc &&
    a.tile.width.basis === b.tile.width.basis &&
    a.tile.width.px === b.tile.width.px &&
    a.tile.gapPx === b.tile.gapPx &&
    a.tile.radius === b.tile.radius &&
    a.tile.showTitle === b.tile.showTitle &&
    a.tile.showBadge === b.tile.showBadge
  );
}

/** ビューポート幅から現在のティアを求める（実寸プレビュー表示用。グリッド描画には使わない） */
export function resolveTier(viewportWidth: number): ContentsViewTier {
  if (viewportWidth >= TIER_BREAKPOINTS.pc) return 'pc';
  if (viewportWidth >= TIER_BREAKPOINTS.tb) return 'tb';
  return 'sp';
}

/**
 * 列数 CSS 変数（--ta-cols-sp/tb/pc）を算出する。
 * 幅モード＋計測済みは実測由来の列数を3つとも同じ値にすることでメディアクエリを無害化し、
 * 同じ CSS ルールを使い回す。それ以外（列数モード、または未計測時のフォールバック）は
 * ティアごとの値をそのまま使い、ティア判定は CSS のメディアクエリに任せる（JS の resize 監視が不要）。
 */
function resolveColumnVars(
  size: ContentsViewSize,
  measuredColumns: number | null
): Pick<ContentsViewVars, '--ta-cols-sp' | '--ta-cols-tb' | '--ta-cols-pc'> {
  if (size.mode === 'width' && measuredColumns !== null) {
    const n = String(measuredColumns);
    return { '--ta-cols-sp': n, '--ta-cols-tb': n, '--ta-cols-pc': n };
  }
  return {
    '--ta-cols-sp': String(size.columns.sp),
    '--ta-cols-tb': String(size.columns.tb),
    '--ta-cols-pc': String(size.columns.pc)
  };
}

/**
 * サムネの object-position。`top` で上に揃うのは上下が切れる画像だけ（左右が切れる画像は中央のまま）。
 * object-position は contain にも効き、横長の画像が枠の上に寄ってしまうので、切り抜くときだけ使う。
 */
function resolveThumbPosition(config: ContentsViewSettings): string {
  const cropsToTop = config.thumbnailFit === 'cover' && config.thumbnailPosition === 'top';
  return cropsToTop ? 'center top' : 'center';
}

/**
 * 設定を CSS 変数へ落とす。
 *
 * viewMode が list / compact のときは列数設定を無視して全ティア 1 列・gap 0 にする
 * （行を横一杯に使うレイアウトのため）。card / tile のときはそれぞれのサイズ設定
 * （resolveSizeConfig）を resolveColumnVars に渡す。
 *
 * サムネの object-fit（--ta-thumb-fit）・object-position（--ta-thumb-position）とタイルの角丸（--ta-tile-radius）は表示形式に依らず
 * 全モード共通のため、どの分岐でもそのまま同じ値を載せる（tile 以外では角丸変数は未使用だが害はない）。
 * gap は resolveEffectiveGapPx が表示形式ごとの値（card=固定16px / tile=ユーザー設定 / list・compact=0）を返す。
 * 外周余白（--ta-view-outer-pad）は resolveOuterPadPx が表示形式ごとの値（tile=gapPx / それ以外=0）を返す。
 */
export function resolveViewVars(
  config: ContentsViewSettings,
  measuredColumns: number | null
): ContentsViewVars {
  const base = {
    '--ta-thumb-fit': config.thumbnailFit,
    '--ta-thumb-position': resolveThumbPosition(config),
    '--ta-tile-radius': `${TILE_RADIUS_PX[config.tile.radius]}px`,
    '--ta-view-gap': `${resolveEffectiveGapPx(config)}px`,
    '--ta-view-outer-pad': `${resolveOuterPadPx(config)}px`
  };
  if (config.viewMode === 'list' || config.viewMode === 'compact') {
    return { ...base, '--ta-cols-sp': '1', '--ta-cols-tb': '1', '--ta-cols-pc': '1' };
  }
  return { ...base, ...resolveColumnVars(resolveSizeConfig(config), measuredColumns) };
}
