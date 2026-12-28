/**
 * 記事 Markdown 内の画像 / リンクの宛先の列挙と書き換え（純関数・文字列処理のみ）。
 * サーバーは CommonJS で remark 系（ESM 専用）を使えないため、行単位の小さな走査で書く。
 * フロント（src/**）からも import されるので Node 依存を入れない。
 * インラインコードは行をまたがない前提で扱う（またぐ稀なケースは書き換え側に倒れる）。
 */

/** 宛先文字列（`<…>` の括弧は外した中身）を受け、置換後の文字列か、触らないなら null を返す */
export type DestinationRewriter = (destination: string) => string | null;

/** `<…>` 付きの宛先は括弧を保ったまま中身だけ解決する */
function rewriteToken(token: string, rewrite: DestinationRewriter): string {
  const bracketed = token.startsWith('<') && token.endsWith('>');
  const replaced = rewrite(bracketed ? token.slice(1, -1) : token);
  if (replaced === null) return token;
  return bracketed ? `<${replaced}>` : replaced;
}

const INLINE_DEST_PATTERN = /(\]\(\s*)(<[^>\n]*>|[^\s)<]+)/g;
const DEFINITION_PATTERN = /^( {0,3}\[[^\]\n]*\]:[ \t]*)(<[^>\n]*>|\S+)/;

/** インラインのリンク・画像の宛先を書き換える（コードを含まない断片に使う） */
function rewriteInline(text: string, rewrite: DestinationRewriter): string {
  return text.replace(
    INLINE_DEST_PATTERN,
    (_all, head: string, dest: string) => head + rewriteToken(dest, rewrite)
  );
}

/** バッククォートの対（同じ長さ）で作るインラインコードを避けて fn をかける */
function mapOutsideInlineCode(line: string, fn: (text: string) => string): string {
  const runs = [...line.matchAll(/`+/g)];
  let out = '';
  let cursor = 0;
  for (let i = 0; i < runs.length; i++) {
    const open = runs[i];
    if (open.index < cursor) continue;
    const closeIdx = runs.findIndex((r, j) => j > i && r[0].length === open[0].length);
    if (closeIdx === -1) continue;
    const close = runs[closeIdx];
    out += fn(line.slice(cursor, open.index));
    out += line.slice(open.index, close.index + close[0].length);
    cursor = close.index + close[0].length;
  }
  return out + fn(line.slice(cursor));
}

function rewriteLine(line: string, rewrite: DestinationRewriter): string {
  const def = DEFINITION_PATTERN.exec(line);
  if (def) {
    return def[1] + rewriteToken(def[2], rewrite) + line.slice(def[0].length);
  }
  return mapOutsideInlineCode(line, (text) => rewriteInline(text, rewrite));
}

const FENCE_OPEN_PATTERN = /^ {0,3}(`{3,}|~{3,})/;

/**
 * 本文中の画像 / リンク / 参照定義の宛先を書き換える。
 * フェンス内とインラインコード内は触らない。rewrite が null を返した宛先はそのまま残す
 */
export function rewriteMarkdownDestinations(
  markdown: string,
  rewrite: DestinationRewriter
): string {
  // 奇数番目が改行（CRLF を保つため区切りも残す）
  const parts = markdown.split(/(\r?\n)/);
  let fence: string | null = null;
  for (let i = 0; i < parts.length; i += 2) {
    const line = parts[i];
    if (fence !== null) {
      const closer = new RegExp(`^ {0,3}\\${fence[0]}{${fence.length},}[ \\t]*$`);
      if (closer.test(line)) fence = null;
      continue;
    }
    const open = FENCE_OPEN_PATTERN.exec(line);
    // バッククォートのフェンスは info 文字列にバッククォートを含められない（インラインコードになる）
    if (open && !(open[1][0] === '`' && line.slice(open[0].length).includes('`'))) {
      fence = open[1];
      continue;
    }
    parts[i] = rewriteLine(line, rewrite);
  }
  return parts.join('');
}

/** 本文中の宛先（`<…>` の括弧は外した中身）を、出現順・重複込みで列挙する */
export function listMarkdownDestinations(markdown: string): string[] {
  const destinations: string[] = [];
  rewriteMarkdownDestinations(markdown, (destination) => {
    destinations.push(destination);
    return null;
  });
  return destinations;
}
