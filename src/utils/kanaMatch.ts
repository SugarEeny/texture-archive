/** 畳み込むカタカナの範囲（U+30A1 ァ 〜 U+30F6 ヶ）。ひらがなとのコードポイント差は 0x60 */
const KATAKANA_RANGE = /[ァ-ヶ]/g;
const KANA_OFFSET = 0x60;

/**
 * 名前照合用のキー。NFC 正規化 → 小文字化 → カタカナ(U+30A1–U+30F6)をひらがなへ畳む。
 *
 * NFC を先に済ませないと、NFD の「バ」（ハ + 結合濁点）が「は + 結合濁点」に畳まれて
 * NFC 保存名の「ば」と一致しない。→ docs/lessons.md「Unicode 正規化（NFC/NFD）と検索の不一致」
 */
export function toMatchKey(value: string): string {
  return value
    .normalize('NFC')
    .toLowerCase()
    .replace(KATAKANA_RANGE, (ch) => String.fromCharCode(ch.charCodeAt(0) - KANA_OFFSET));
}

/**
 * 前方一致。**両辺とも `toMatchKey` を通した文字列**を渡すこと。
 * ここで再正規化しないのは、候補側のキーを呼び出し側が Map にキャッシュできるようにするため。
 */
export function startsWithKey(key: string, queryKey: string): boolean {
  return key.startsWith(queryKey);
}

/** 部分一致。`startsWithKey` と同じく、両辺とも `toMatchKey` 済みの文字列を渡すこと */
export function includesKey(key: string, queryKey: string): boolean {
  return key.includes(queryKey);
}

/**
 * 画面の絞り込み欄の当たり判定（部分一致）。両辺をその場で `toMatchKey` に通す。
 * 候補が多く同じ文字列を何度も照合する所では、キーを Map にキャッシュして `includesKey` を使うこと。
 */
export function includesMatch(text: string, query: string): boolean {
  return toMatchKey(text).includes(toMatchKey(query));
}
