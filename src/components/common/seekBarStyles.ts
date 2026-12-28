/**
 * シークバーの当たり判定拡張クラス。
 *
 * Radix Slider は Thumb が絶対配置のラッパーに入り Root の高さに寄与しないため、
 * Root（＝ポインタ判定領域）の高さ = Track の h-1.5 = 6px となりクリックを外しやすい。
 * 上下 padding で判定だけ 22px に広げ、同値の負マージンでレイアウト上の占有量を 6px に戻す
 * （バーの見た目・パネルの高さは変わらない）。
 *
 * 値の算出は Root の rect.width / rect.left のみを参照するため縦方向の拡張は安全。
 * 横方向の padding は Root と Track の幅がズレてシーク位置が狂うため付けてはいけない。
 */
export const SEEKBAR_HIT_AREA = '-my-2 py-2';
