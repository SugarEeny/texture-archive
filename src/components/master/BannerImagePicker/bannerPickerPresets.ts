export type BannerPickerPreset = 'planBanner' | 'creatorCover';

interface PresetDef {
  label: string;
  hint: string;
  /** プレビュー枠の比率（Tailwind クラスは静的な文字列で書く） */
  previewAspect: string;
  /** 未設定の破線帯の高さ */
  bandHeight: string;
  previewAlt: string;
  /**
   * 登録済みのときの並べ方。stacked = プレビューの下に情報（全幅）、
   * beside = @lg 以上でプレビュー（240px）の右に情報と操作。@lg は欄の列が持つ @container に対する幅
   */
  layout: 'stacked' | 'beside';
}

export const BANNER_PICKER_PRESETS: Record<BannerPickerPreset, PresetDef> = {
  planBanner: {
    label: 'バナー画像',
    hint: '横長（16:9〜3:1 程度）・png / webp / jpeg / gif',
    previewAspect: 'aspect-[2/1]',
    bandHeight: 'h-10',
    previewAlt: 'バナー画像のプレビュー',
    layout: 'beside'
  },
  creatorCover: {
    label: 'カバー画像',
    hint: '横長（3:1〜4:1 程度）・png / webp / jpeg / gif',
    previewAspect: 'aspect-[4/1]',
    // @lg は欄の列が持つ @container に対する幅
    bandHeight: 'h-10 @lg:h-16',
    previewAlt: 'カバー画像のプレビュー',
    layout: 'stacked'
  }
};
