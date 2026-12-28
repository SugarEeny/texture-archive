import { HttpError } from '../HttpError';

/**
 * CSV のバイト列を UTF-8 として読む。
 *
 * 取り込みは人が表計算で保存したファイルを受けるので、**文字コードの取り違えが最も多い失敗**になる。
 * ここで黙って化けさせると「タグ名が全部文字化けした状態で正常に取り込まれる」という、
 * all-or-nothing でも防げない最悪の結末になるため、疑わしいものは全て弾いて理由を返す。
 *
 * フロントは `File` を生バイトのまま送る（`file.text()` を使わない）。ブラウザ側で先に文字列化すると
 * この判定ができなくなり、化けたまま届く。
 */

/** UTF-16 LE / BE と ZIP(xlsx) の先頭バイト。UTF-8 としては不正または紛らわしいので個別に案内する */
const SIGNATURES: ReadonlyArray<{ bytes: readonly number[]; message: string }> = [
  {
    bytes: [0xff, 0xfe],
    message: 'UTF-16 のファイルです。CSV UTF-8（コンマ区切り）で保存し直してください'
  },
  {
    bytes: [0xfe, 0xff],
    message: 'UTF-16 のファイルです。CSV UTF-8（コンマ区切り）で保存し直してください'
  },
  {
    bytes: [0x50, 0x4b, 0x03, 0x04],
    message: '.xlsx は読めません。CSV UTF-8（コンマ区切り）で保存し直してください'
  }
];

const ENCODING_HINT =
  'UTF-8 の CSV ではありません。Excel では「CSV UTF-8（コンマ区切り）」で保存してください';

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  if (bytes.length < signature.length) return false;
  return signature.every((b, i) => bytes[i] === b);
}

/** 文字位置から物理行番号（1 起点）を出す。エラー文言を表計算の行番号に合わせるため */
function lineOf(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (text[i] === '\n') line++;
  }
  return line;
}

/**
 * 先頭の BOM を全て剥がす。
 *
 * `TextDecoder('utf-8')` は先頭 BOM を 1 つだけ落とす。表計算を経由すると BOM 付きファイルへ
 * さらに BOM が足されることがあり、残った `U+FEFF` は最初の列名（`id`）に貼り付いて
 * 「id 列がありません」という無関係なエラーに化けるので、ここで繰り返し剥がす。
 */
function stripLeadingBoms(text: string): string {
  let start = 0;
  while (text.charCodeAt(start) === 0xfeff) start++;
  return start === 0 ? text : text.slice(start);
}

/**
 * @param bytes 受け取った生バイト列
 * @returns BOM を除去した UTF-8 文字列
 * @throws HttpError(400) 空 / UTF-16 / xlsx / UTF-8 として不正 / 途中に BOM・置換文字がある場合
 */
export function decodeCsvBytes(bytes: Uint8Array): string {
  if (bytes.length === 0) {
    throw new HttpError(400, 'ファイルが空です');
  }
  const signature = SIGNATURES.find((s) => startsWith(bytes, s.bytes));
  if (signature) {
    throw new HttpError(400, signature.message);
  }

  let decoded: string;
  try {
    // fatal:true にしないと不正バイトが U+FFFD へ置換され、化けたまま取り込まれる
    decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new HttpError(400, ENCODING_HINT);
  }

  const text = stripLeadingBoms(decoded);
  if (text.trim() === '') {
    throw new HttpError(400, 'ファイルが空です');
  }

  // fatal デコードを通った後でも、元データが既に置換文字を含んでいることはある
  // （別のツールが一度化けさせた後に UTF-8 で保存した場合）。それを正常な入力として扱わない
  const replacement = text.indexOf('�');
  if (replacement !== -1) {
    throw new HttpError(
      400,
      `${ENCODING_HINT}（${lineOf(text, replacement)}行目に不明な文字があります）`
    );
  }
  const innerBom = text.indexOf('﻿');
  if (innerBom !== -1) {
    throw new HttpError(
      400,
      `ファイルの途中に BOM が含まれています（${lineOf(text, innerBom)}行目）`
    );
  }
  return text;
}
