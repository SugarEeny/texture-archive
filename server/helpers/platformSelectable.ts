import type { PlatformType } from './platformUtils';

/**
 * 作品の種類ごとに選べるプラットフォーム種別の判定。画面（src/utils/platformSelectable.ts が再エクスポート）と
 * サーバー（作品の種類の付け替え）で同じものを読む。
 * 購入の作品はサブスク系サイトでの買い切りもあるため全種別を選べる。それ以外は同じ種別のみ。
 */
export function isPlatformSelectableFor(kind: PlatformType, platformType: PlatformType): boolean {
  return kind === 'purchase' || kind === platformType;
}
