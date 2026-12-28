/**
 * 責務: 配色（アクセント / モノクロ）の読み書きと <html> への適用。
 * 明るさ（ライト/ダーク/システム）は next-themes が `<html>` の `.dark` で担当しており、これとは独立した軸。
 * 利用元: main.tsx（描画前に applyColorPalette() を呼ぶ）/ AppearanceSection（切替 UI）
 * 依存: safeLocalStorage（例外安全な localStorage ラッパー）
 */
import { useState } from 'react';
import { safeGetItem, safeSetItem } from '../utils/safeLocalStorage';

export type ColorPalette = 'accent' | 'mono';

const LS_KEY = 'ta:theme:palette';
const PALETTES: ColorPalette[] = ['accent', 'mono'];

function load(): ColorPalette {
  const s = safeGetItem(LS_KEY);
  return s && (PALETTES as string[]).includes(s) ? (s as ColorPalette) : 'accent';
}

/** <html> に .mono クラスを付け外しする。引数省略時は保存値を読む（main.tsx の描画前に呼ぶ）。 */
export function applyColorPalette(p?: ColorPalette): void {
  const palette = p ?? load();
  document.documentElement.classList.toggle('mono', palette === 'mono');
}

export function useColorPalette() {
  const [palette, setPaletteState] = useState<ColorPalette>(() => load());
  const setPalette = (p: ColorPalette) => {
    safeSetItem(LS_KEY, p);
    applyColorPalette(p);
    setPaletteState(p);
  };
  return { palette, setPalette };
}
