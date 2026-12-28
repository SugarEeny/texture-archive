export interface InsertResult {
  value: string;
  /** 挿入した文字列の直後。呼び出し側が setSelectionRange で戻す */
  caret: number;
}

/**
 * textarea のキャレット位置へ Markdown 断片を差し込む純粋関数。
 *
 * 前後に空行を補って**独立した段落**にする。補わないと `本文![表紙](ta:page/1)` のように
 * 段落の途中へ入り、画像が `<p>` の中でインライン扱いになってレイアウトが崩れる。
 * 選択範囲があればそれを置き換える（選んだテキストを画像に差し替える操作になる）。
 */
export function insertAtCursor(
  value: string,
  start: number,
  end: number,
  snippet: string
): InsertResult {
  const from = Math.max(0, Math.min(start, value.length));
  const to = Math.max(from, Math.min(end, value.length));
  const before = value.slice(0, from);
  const after = value.slice(to);

  const prefix = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const suffix = !after || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';

  const head = before + prefix + snippet;
  return { value: head + suffix + after, caret: head.length };
}
