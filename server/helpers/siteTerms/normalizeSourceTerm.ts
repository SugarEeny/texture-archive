import { normalizeSourceRole } from '../creatorRoles/normalizeSourceRole';

/**
 * 採録の用語表記（作品形式・レーティング）を、対応表 `SiteTermAlias` の鍵の形へ揃える:
 * **trim + NFC（大小は畳まない）**。
 *
 * 役割表記の正規化（`creatorRoles/normalizeSourceRole`）と**まったく同じ規則**なので、
 * コピーせず実装をそのまま再エクスポートする。役割と用語で規則が食い違うと、採録の
 * 種目ごとに「同じ見た目の表記なのに片方だけ引ける」というつまずきが起きるため
 * （`docs/patterns.md`「NFC 正規化（書き込み時 + クエリ時）」と同じ動機）。
 * **規則を変えたい時は `creatorRoles/normalizeSourceRole.ts` を直す**（このファイルではない）。
 * 同一実装であることは `creatorRoles/normalizeSourceRole.test.ts` の
 * 「normalizeSourceTerm と同じ実装であること」で固定してある。
 */
export const normalizeSourceTerm = normalizeSourceRole;
