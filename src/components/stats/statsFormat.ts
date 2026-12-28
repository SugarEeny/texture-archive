/**
 * 統計ページの数値整形。
 *
 * 割合の計算はストレージ管理と同じ実装を使う（0 除算ガードを二重に持たない）。
 * ここから再輸出しておくと、統計側の import 先が statsFormat 1 つに揃う。
 */
export { toPercent, formatPercent } from '../../utils/storageUsage';

const SECOND_MS = 1_000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * 閲覧時間の日本語表記。
 *
 * **常に上位 2 単位まで**に落とす（「4日4時間30分」とは出さない）。
 * 分だけで押し通すと総閲覧時間が 6000分 のような読めない数字になり、
 * 逆に 3 単位並べるとタイルの 1 行に収まらない。
 */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0秒';

  if (ms >= DAY_MS) {
    const days = Math.floor(ms / DAY_MS);
    const hours = Math.floor((ms % DAY_MS) / HOUR_MS);
    return hours > 0 ? `${days}日${hours}時間` : `${days}日`;
  }
  if (ms >= HOUR_MS) {
    const hours = Math.floor(ms / HOUR_MS);
    const minutes = Math.floor((ms % HOUR_MS) / MINUTE_MS);
    return minutes > 0 ? `${hours}時間${minutes}分` : `${hours}時間`;
  }
  // 1 時間未満で秒まで出すと桁が揺れて一覧が読みにくいので分で丸める
  if (ms >= MINUTE_MS) return `${Math.floor(ms / MINUTE_MS)}分`;
  return `${Math.floor(ms / SECOND_MS)}秒`;
}

/** 件数・ページ数などの桁区切り。統計は 6 桁を超えるので区切りが要る */
export function formatCount(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Math.round(value).toLocaleString('ja-JP');
}

/**
 * 既に割合（0〜100）として求めてある値の表示。
 * 分子分母から求める場合は {@link formatPercent} を使う。
 */
export function formatPercentValue(percent: number, fractionDigits = 0): string {
  if (!Number.isFinite(percent)) return '0%';
  return `${percent.toFixed(fractionDigits)}%`;
}
