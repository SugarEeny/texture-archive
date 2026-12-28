/**
 * RFC4180 の CSV を読む状態機械。
 *
 * **例外を投げない**（`{ ok: false, ... }` を返す）。呼び出し側は封筒レベルの失敗を
 * 400 に、行単位の失敗を「エラー一覧」に振り分けたいので、ここで throw されると
 * 両者が混ざる。
 *
 * 行番号は**物理行番号**（先頭行 = 1）で返す。セル内改行があっても表計算の行番号と
 * ずれないようにするためで、これを守らないと「42行目を直してください」が嘘になる。
 */

export interface CsvRecord {
  /** レコードが始まった物理行番号（1 起点） */
  line: number;
  cells: string[];
}

export type CsvParseResult =
  | { ok: true; records: CsvRecord[] }
  | { ok: false; message: string; line: number; column: number };

/** Excel が書くことがある区切り指定行。読み飛ばすが行数には数える（行番号を物理に保つため） */
function isSepDirective(text: string, start: number): boolean {
  return /^sep=./i.test(text.slice(start, start + 5));
}

/** 空行（全セルが空白のみ）は件数に数えない。末尾改行の有無で件数が変わらないようにするため */
function isBlankRecord(cells: readonly string[]): boolean {
  return cells.every((c) => c.trim() === '');
}

export function parseCsv(text: string): CsvParseResult {
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let field = '';
  let line = 1;
  let recordLine = 1;
  let column = 1;
  let quoted = false;
  let quoteStartLine = 1;
  let quoteStartColumn = 1;
  let fieldStarted = false;
  let i = 0;

  if (isSepDirective(text, 0)) {
    while (i < text.length && text[i] !== '\n' && text[i] !== '\r') i++;
  }

  const endRecord = (): void => {
    cells.push(field);
    if (!isBlankRecord(cells)) records.push({ line: recordLine, cells });
    cells = [];
    field = '';
    fieldStarted = false;
    column = 1;
  };

  while (i < text.length) {
    const ch = text[i] as string;

    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        // 閉じ引用符の直後に来てよいのは区切り・改行・終端だけ。`"ABC"DEF` を黙って通さない
        const next = text[i];
        if (next !== undefined && next !== ',' && next !== '\n' && next !== '\r') {
          return { ok: false, message: '引用符の閉じ方が正しくありません', line, column };
        }
        continue;
      }
      // セル内改行は \n に揃える。CRLF のまま持つと、同じ内容が書き出し方によって
      // 別の文字列になり「変更なし」の判定がずれる
      if (ch === '\r') {
        field += '\n';
        line++;
        i += text[i + 1] === '\n' ? 2 : 1;
        continue;
      }
      if (ch === '\n') {
        field += '\n';
        line++;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }

    if (ch === '"') {
      if (fieldStarted || field !== '') {
        return { ok: false, message: '引用符はセルの先頭にしか置けません', line, column };
      }
      quoted = true;
      fieldStarted = true;
      quoteStartLine = line;
      quoteStartColumn = column;
      i++;
      continue;
    }
    if (ch === ',') {
      cells.push(field);
      field = '';
      fieldStarted = false;
      column++;
      i++;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      endRecord();
      i += ch === '\r' && text[i + 1] === '\n' ? 2 : 1;
      line++;
      recordLine = line;
      continue;
    }
    field += ch;
    fieldStarted = true;
    i++;
  }

  if (quoted) {
    return {
      ok: false,
      message: '引用符が閉じていません',
      line: quoteStartLine,
      column: quoteStartColumn
    };
  }
  // 末尾に改行が無い場合の最終レコード。空なら isBlankRecord が落とす
  if (cells.length > 0 || field !== '' || fieldStarted) endRecord();
  return { ok: true, records };
}
