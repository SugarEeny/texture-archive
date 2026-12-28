import type { ViewerSurfaceSettings, ViewerSurface, ViewerSettings } from '../../types/viewer';

export const DIRECTION_OPTIONS = [
  { value: 'ltr', label: '右方向（左綴じ）', description: '横書きの書籍用 次のページは右' },
  { value: 'rtl', label: '左方向（右綴じ）', description: '縦書きの書籍用 次のページは左' },
  { value: 'ttb', label: '下方向（縦読み）', description: '縦読みの書籍用 次のページは下' }
];
export const LAYOUT_OPTIONS = [
  { value: 'single', label: '単ページ', description: '画像1枚のみ表示' },
  { value: 'spread', label: '見開き', description: '画像2枚並べて表示 画像が横長の場合は1枚' }
];
export const PAGE_MODE_OPTIONS = [
  { value: 'paged', label: 'ページ送り', description: '1ページずつめくる' },
  { value: 'scroll', label: 'スクロール', description: '縦にスクロールして読む' }
];
export const QUALITY_OPTIONS = [
  { value: 'auto', label: '自動', description: '画面幅に応じてオリジナル画像と軽量画像を使い分け' },
  { value: 'original', label: 'オリジナル', description: 'オリジナルの画像を利用' },
  {
    value: 'light',
    label: '軽量（長辺2048px）',
    description: '画像の長辺を2048pxに制限 初回閲覧時に変換処理が発生'
  }
];

export const INTERPOLATION_OPTIONS = [
  { value: 'auto', label: '滑らか', description: 'ドットをぼかして補間 写真・イラスト向け' },
  { value: 'pixelated', label: 'なし', description: 'ドットをそのまま拡大 ドット絵・線画向け' }
];

/**
 * 補間設定の注記文を組み立てる。
 *
 * ビューア内での変更は保存されない（この作品を開いている間だけ有効）ので、
 * 他のビューア設定と挙動が違うことを必ず伝える。ルールが効いている場合はその出どころも示す
 * （「なぜこの作品だけ見え方が違うのか」がその場で分かるようにする）。
 */
/** 全体表示の引き伸ばしトグルの注記。ビューア内の変更は保存されないことを明示する */
export const FIT_UPSCALE_NOTE =
  '画面より小さい画像を画面いっぱいまで拡大します。ここでの変更は保存されません。';

export function buildInterpolationNote(ruleTagLabel: string | null): string {
  const base = '縮小して表示している間は常に滑らかになります。';
  if (!ruleTagLabel) return base;
  return `${base} 現在はタグ「${ruleTagLabel}」のルールで自動適用中です（ここでの変更はこの作品を開いている間だけ有効）。`;
}

/**
 * 方向変更を設定オブジェクトに適用する。
 * - ttb 選択時: direction=ttb, layout=single（縦読みは単ページのみ）に正規化
 * - rtl/ltr 選択時: direction を更新し、pageMode=paged に正規化（横方向はページ送り固定）
 */
export function applyDirectionChange(
  settings: ViewerSurfaceSettings,
  direction: string
): ViewerSurfaceSettings {
  if (direction === 'ttb') {
    return { ...settings, direction: 'ttb', layout: 'single' };
  }
  return {
    ...settings,
    direction: direction as ViewerSurfaceSettings['direction'],
    pageMode: 'paged'
  };
}

// 全画像タイプ(manga/cg/image)の指定 surface の imageGap を一括設定する（連動チェック用）。
// 対象 surface 以外のフィールドと text 設定は保持する。
export function applyImageGapToAll(
  all: ViewerSettings,
  surface: ViewerSurface,
  gap: number
): ViewerSettings {
  return {
    ...all,
    manga: { ...all.manga, [surface]: { ...all.manga[surface], imageGap: gap } },
    cg: { ...all.cg, [surface]: { ...all.cg[surface], imageGap: gap } },
    image: { ...all.image, [surface]: { ...all.image[surface], imageGap: gap } }
  };
}
