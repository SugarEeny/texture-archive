/**
 * 採録の役割表記（サイトの見出し）を、対応表 `CreatorRoleAlias` の鍵の形へ揃える: **trim + NFC**。
 *
 * 書き込み（`POST /role-aliases` の zod transform / `rememberRoleAliases`）と参照（`resolveSourceRoles`）の
 * 両方がこの 1 本を通る。片側だけ正規化すると「同じ文字列・2 つの書き手・2 つの結果」になり、
 * 覚えたはずの対応が次の採録で引けない（docs/patterns.md「NFC 正規化（書き込み時 + クエリ時）」）。
 *
 * **大小は畳まない**（'CV' と 'cv' は別の鍵）。採録の保存規則（`shortTextField`）・タグ別名・
 * タグカテゴリー（`normalizeCategoryName`）も畳んでおらず、畳むと管理画面（/master/role-aliases）に
 * 出る表記が拡張の送った姿と食い違う。見出しの大小を揺らすサイトには対応表に 2 行要るが、
 * 取り込みダイアログの「未割当」バッジで気付けるので運用で回る。
 *
 * 空文字を弾くのはここではなく呼び出し側の zod（空白だけの入力は '' になる）。
 */
export function normalizeSourceRole(raw: string): string {
  return raw.trim().normalize('NFC');
}
