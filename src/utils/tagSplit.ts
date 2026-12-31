/**
 * 分割対象の括弧（開き → 閉じ）。
 *
 * **`『』` は対象外** — 作品名タグ（`『作品A』`）そのものが括弧で表現されるため、
 * 分割すると名前を壊してしまう。
 */
const BRACKET_PAIRS = new Map<string, string>([
  ['(', ')'],
  ['（', '）'],
  ['[', ']'],
  ['［', '］']
]);

/**
 * 括弧の中から新しく作るタグに付けるカテゴリー。「キャラと分けて付ける」（`autoSplit`）が
 * ちょうど 1 つのときだけ決まり、複数あれば決めない。
 */
export function findCostumeCategory<T extends { autoSplit: boolean }>(
  categories: readonly T[]
): T | null {
  const costumes = categories.filter((c) => c.autoSplit);
  return costumes.length === 1 ? costumes[0] : null;
}

export type SplitSuggestion = { base: string; inner: string[] };

type ScanResult = { outside: string; inner: string[] };

/**
 * 最外側の括弧だけで文字列を「括弧の外」と「括弧の中」へ分ける。
 *
 * 深さを数えるので入れ子（`太郎(作品A(続編))`）は最外側でだけ割れる。
 * 閉じ括弧は**開いた括弧と同じ種類のものだけ**が相方になり、
 * 閉じられないまま終端に達したら「どこまでが中身か読めない」ので null を返す。
 */
function scanBrackets(title: string): ScanResult | null {
  const outside: string[] = [];
  const inner: string[] = [];
  let open: string | null = null;
  let close = '';
  let depth = 0;
  let buf = '';

  for (const ch of title) {
    if (open === null) {
      const closing = BRACKET_PAIRS.get(ch);
      if (closing === undefined) {
        buf += ch;
        continue;
      }
      outside.push(buf);
      buf = '';
      open = ch;
      close = closing;
      depth = 1;
      continue;
    }
    if (ch === open) depth += 1;
    else if (ch === close) {
      depth -= 1;
      if (depth === 0) {
        inner.push(buf);
        buf = '';
        open = null;
        continue;
      }
    }
    buf += ch;
  }

  if (open !== null) return null;
  outside.push(buf);
  return { outside: outside.join(''), inner };
}

/**
 * 括弧を含むタグ名から分割先の初期値を出す。
 *
 * 一括棚卸し画面で「`佐藤太郎(制服)` を `佐藤太郎` + `制服` に割る」候補を作るための関数。
 * 括弧の外を全て連結したものが `base`、最外側の括弧の中身が `inner`。
 *
 * 分割の意図が読めないものは全て null（＝候補に出さない）:
 * 括弧が無い／中身が空（`太郎()`）／base が空（`(作品A)` は分割でなく実質リネーム）／
 * 閉じられていない括弧。
 */
export function suggestSplit(title: string): SplitSuggestion | null {
  const scanned = scanBrackets(title);
  if (scanned === null || scanned.inner.length === 0) return null;

  const base = scanned.outside.trim();
  if (base === '') return null;

  const inner = scanned.inner.map((part) => part.trim());
  if (inner.some((part) => part === '')) return null;

  return { base, inner };
}
