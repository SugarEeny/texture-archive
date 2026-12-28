// 文章ビューアーの表示設定（フロント内部表現）。
// サーバー保存形（appSettings viewerSettings.text の pc/sp サーフェス）と同形を保つこと。

export type DocumentWritingModeSetting = 'horizontal' | 'vertical';
export type DocumentFontFamily = 'mincho' | 'gothic';
export type DocumentTheme = 'light' | 'dark' | 'sepia';
/** 本文の上下に常時表示する情報帯の6枠（上下 × 左/中央/右）に割り当てられる項目 */
export type DocumentInfoItem = 'none' | 'clock' | 'page' | 'title' | 'chapter';
/** ページ送り方式（1画面ずつめくる / 連続スクロール） */
export type DocumentPageMode = 'paged' | 'scroll';
/** 進捗の見せ方（ページ数 / 進捗率）。どちらのページ送り方式でも効く */
export type DocumentProgressDisplay = 'percent' | 'page';
/** 本文レイアウト（単ページ / 見開き）。画像ビューアの ViewerLayout と同一語彙 */
export type DocumentLayout = 'single' | 'spread';

export interface DocumentViewerSettings {
  writingMode: DocumentWritingModeSetting;
  fontFamily: DocumentFontFamily;
  /** px */
  fontSize: number;
  /** 倍率（1.2〜2.6） */
  lineHeight: number;
  /** px */
  pageMargin: number;
  theme: DocumentTheme;
  ruby: boolean;
  pageMode: DocumentPageMode;
  progressDisplay: DocumentProgressDisplay;
  /**
   * 保存値は「意図」であり見た目そのものではない。見開きは大きな横長画面かつページ送り方式の
   * ときだけ成立し（spreadGeometry.canUseSpread）、条件を外れると単ページで描画されるが値は
   * 書き戻さない（画像ビューアの applyDirectionChange とは意図的に流儀を分けている: 縦読みは
   * ユーザーの選択だが画面サイズは選択ではないため、環境要因で保存値を壊さない）
   */
  layout: DocumentLayout;
  /** 見開きのノドに区切り線を引くか（layout='spread' のときのみ効く） */
  spreadDivider: boolean;
  infoTopLeft: DocumentInfoItem;
  infoTopCenter: DocumentInfoItem;
  infoTopRight: DocumentInfoItem;
  infoBottomLeft: DocumentInfoItem;
  infoBottomCenter: DocumentInfoItem;
  infoBottomRight: DocumentInfoItem;
}

export const DEFAULT_DOCUMENT_VIEWER_SETTINGS: DocumentViewerSettings = {
  writingMode: 'horizontal',
  fontFamily: 'mincho',
  fontSize: 17,
  lineHeight: 1.8,
  pageMargin: 24,
  theme: 'light',
  ruby: true,
  pageMode: 'paged',
  progressDisplay: 'page',
  layout: 'single',
  spreadDivider: true,
  infoTopLeft: 'none',
  infoTopCenter: 'chapter',
  infoTopRight: 'none',
  infoBottomLeft: 'page',
  infoBottomCenter: 'none',
  infoBottomRight: 'clock'
};

/** テーマプリセット → 背景/文字色。DocumentViewerBody のルート style に適用する */
export const DOCUMENT_THEME_COLORS: Record<DocumentTheme, { background: string; color: string }> = {
  light: { background: '#f7f6f2', color: '#1a1a1a' },
  dark: { background: '#121212', color: '#d4d4d4' },
  sepia: { background: '#f3e9d2', color: '#3b2f1e' }
};

/**
 * レイアウトに影響する設定 + viewport をページ実測キャッシュのキーへ直列化する。
 * pageMode は含めない: 1ページに入る文字数はページ送り方式に依存しないため、
 * 含めるとモードを往復するたびに有効な実測を捨てて総ページ数が「約N」へ戻ってしまう
 * （情報帯の設定を含めてはいけないのと同じ理由）。
 */
export function buildLayoutKey(
  settings: DocumentViewerSettings,
  viewport: { width: number; height: number } | null
): string {
  return [
    settings.writingMode,
    settings.fontFamily,
    settings.fontSize,
    settings.lineHeight,
    settings.pageMargin,
    settings.ruby ? 'ruby' : 'noruby',
    viewport ? `${viewport.width}x${viewport.height}` : 'novp'
  ].join('|');
}
