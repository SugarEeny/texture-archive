import { toMatchKey } from '../matchKey';

/**
 * 全角の数字（U+FF10–FF19）・英字（U+FF21–FF3A / U+FF41–FF5A）。ASCII とのコードポイント差は 0xFEE0。
 * NFKC を全掛けしないのは、記号（丸数字・全角括弧など）まで畳んで副作用が出るため。
 */
const FULLWIDTH_ALNUM = /[０-９Ａ-Ｚａ-ｚ]/g;
const FULLWIDTH_OFFSET = 0xfee0;

/**
 * 巻/話マーカー。数字ごと丸ごと落とす。
 * 記号除去（PUNCT_SPACE）より必ず先に掛けること — 先に `.` が消えると `vol.3` の 3 が残る。
 */
export const VOLUME_MARKERS: readonly RegExp[] = [
  /第?\s*\d+(?:[.．]\d+)?\s*(?:巻|話|回|部|章|集|冊|篇|編|幕)/g,
  /(?:vol|volume|no|part|chapter|ch|ep|episode|act|book)\.?\s*\d+(?:\.\d+)?/g,
  /[#＃]\s*\d+/g,
  /[(（[［{｛]\s*\d+(?:\.\d+)?\s*[)）\]］}｝]/g,
  /[上中下前後]巻/g
];

/** 末尾の分冊表記。裸数字より先に落とす */
export const TAIL_EDITION = /(?:前編|後編|中編|完結編|上|中|下)$/;
/** 末尾の裸数字（区切り記号ごと）。`ONE PIECE 1` の ` 1` を落とす */
export const TAIL_NUMBER = /[\s_\-‐–—~〜・]*\d+(?:\.\d+)?$/;
/** 記号（句読点 P・記号 S）と空白。幹には残さない */
export const PUNCT_SPACE = /[\p{P}\p{S}\s]+/gu;

/** 全角英数を ASCII へ畳む（1段目） */
export function foldFullwidthAlnum(value: string): string {
  return value.replace(FULLWIDTH_ALNUM, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - FULLWIDTH_OFFSET)
  );
}

/** 巻/話マーカーを順に除去する */
function stripVolumeMarkers(value: string): string {
  return VOLUME_MARKERS.reduce((acc, marker) => acc.replace(marker, ''), value);
}

/**
 * 作品タイトルから照合用の「幹」を作る。同じシリーズの巻数違いが同一の幹になることがゴール。
 *
 * 手順の順序が本質:
 * 1. 全角英数 → ASCII（`ONE PIECE １` の全角数字を末尾巻数として扱えるようにする）
 * 2. 照合キー化（NFC → 小文字 → カタカナ→ひらがな。NFC を先にやる理由は `toMatchKey` を参照）
 * 3. 巻/話マーカー除去（2 で小文字化済みなので `VOL.3` 等は小文字パターンだけで足りる）
 * 4. 末尾の分冊表記 → 末尾の裸数字（この順。`完結編` 等を先に落とす）
 * 5. 記号・空白の全除去（3 より必ず後。先に `.` が消えると `vol.3` の 3 が残ってしまう）
 * 6. 空になったらフォールバック（全件マッチする空の幹を作らない）
 */
export function buildTitleStem(raw: string): string {
  const key = toMatchKey(foldFullwidthAlnum(raw));
  const stem = stripVolumeMarkers(key)
    .replace(TAIL_EDITION, '')
    .replace(TAIL_NUMBER, '')
    .replace(PUNCT_SPACE, '');
  // 巻表記だけのタイトル（`第1巻` `#3` 等）が全消えして全件マッチするのを防ぐ。
  // マーカー除去を飛ばし、記号除去だけを掛けた文字列に退避する。
  return stem === '' ? key.replace(PUNCT_SPACE, '') : stem;
}
