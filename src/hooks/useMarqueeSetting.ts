/**
 * 責務: 長い名前を流して表示するか（端末ローカル・既定 ON）の読み書きと <html> への適用。
 * OFF のとき <html> に .no-marquee を付け、index.css が MarqueeText の流す層を隠して省略表示に戻す
 * （各 MarqueeText を再描画せずに画面中へ即反映させるため、配色の .mono と同じく class で切り替える）。
 * 利用元: main.tsx（描画前に applyMarqueeSetting() を呼ぶ）/ AppearanceSection（切替 UI）
 * 依存: safeLocalStorage（例外安全な localStorage ラッパー）
 */
import { useState } from 'react';
import { safeGetItem, safeSetItem } from '../utils/safeLocalStorage';

const LS_KEY = 'ta:display:marquee';

/** LS には 'true' / 'false' 文字列で保存。未保存や不正値は既定 true。 */
function load(): boolean {
  return safeGetItem(LS_KEY) !== 'false';
}

/** <html> に .no-marquee を付け外しする。引数省略時は保存値を読む（main.tsx の描画前に呼ぶ）。 */
export function applyMarqueeSetting(on?: boolean): void {
  const enabled = on ?? load();
  document.documentElement.classList.toggle('no-marquee', !enabled);
}

export function useMarqueeSetting() {
  const [marquee, setMarqueeState] = useState<boolean>(() => load());
  const setMarquee = (v: boolean) => {
    safeSetItem(LS_KEY, v ? 'true' : 'false');
    applyMarqueeSetting(v);
    setMarqueeState(v);
  };
  return { marquee, setMarquee };
}
