/** 畳み込むカタカナの範囲（U+30A1 ァ 〜 U+30F6 ヶ）。ひらがなとのコードポイント差は 0x60 */
const KATAKANA_RANGE = /[ァ-ヶ]/g;
const KANA_OFFSET = 0x60;

/**
 * 照合キー化: NFC 正規化 → 小文字化 → カタカナ(U+30A1–U+30F6)をひらがなへ畳む。
 *
 * `src/utils/kanaMatch.ts` の `toMatchKey` と同一の変換。変更時は両方を揃えること
 * （サーバはフロントの src を production 依存にしない方針のため、意図的に二重実装している）。
 *
 * NFC を必ず先に済ませる。NFD の「バ」（ハ + 結合濁点）が「は + 結合濁点」に畳まれると、
 * NFC 保存名の「ば」と一致しなくなる。→ docs/lessons.md「Unicode 正規化（NFC/NFD）と検索の不一致」
 */
export function toMatchKey(value: string): string {
  return value
    .normalize('NFC')
    .toLowerCase()
    .replace(KATAKANA_RANGE, (ch) => String.fromCharCode(ch.charCodeAt(0) - KANA_OFFSET));
}
