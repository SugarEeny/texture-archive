/**
 * 責務: 「この名前は既存のエンティティと同じものか」の判定を1箇所に持つ。
 * 利用元: 作品追加・編集フォームの「(新規作成)」バッジ（シリーズ / パブリッシャー / 作者）
 *
 * **同一性の判定であって、検索の当たり判定ではない。** 隣にある kanaMatch の `toMatchKey`
 * （NFC + 小文字化 + カタカナ→ひらがな）は候補を**見つけやすくする**ための緩い正規化で、
 * こちらへ流用してはいけない。畳んだ判定で「既存」と表示しても、保存時には別行が作られ、
 * 表示が嘘になる。
 *
 * 揃える相手は**書き込み側**（server/helpers/entityResolver.ts の findOrCreateByName）:
 *   - `name.normalize('NFC')` してから完全一致で引く → ここも NFC 完全一致
 *   - 大小は畳まない → `Series.title` / `Publisher.name` / `Creator` は SQLite の UNIQUE で
 *     COLLATE NOCASE を持たないため、'ONE PIECE' と 'one piece' は**共存できる別行**
 *   - trim しない → trim が要る欄（クレジットの追加行など）は呼び出し側で trim してから渡す
 */
export function isSameEntityName(a: string, b: string): boolean {
  return a.normalize('NFC') === b.normalize('NFC');
}

/**
 * 候補の**本名または別名**のどれかに一致すれば「既存」。
 *
 * 保存時の解決順（`server/helpers/entityResolver.ts`: 本名 → 別名 → 新規作成、C5）に
 * 合わせるための拡張。本名だけを見ると、統合・改名で消えた旧名（別名）を入力したときに
 * 「(新規作成)」と表示してしまうが、実際の保存は別名側で既存へ解決されるため表示が嘘になる。
 * 比較ルールは本名・別名とも `isSameEntityName` のまま（NFC 完全一致・大小を畳まない・
 * trim しない）で、書き込み側の一意性判定と揃える。
 */
export function isExistingEntityName(
  candidates: readonly { name: string; aliases: readonly string[] }[],
  value: string
): boolean {
  return candidates.some(
    (c) =>
      isSameEntityName(c.name, value) || c.aliases.some((alias) => isSameEntityName(alias, value))
  );
}
