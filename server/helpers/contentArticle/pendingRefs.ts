/**
 * 保存前のファイルスロットのファイルを指す記事 Markdown の未確定参照（純関数・文字列処理のみ）。
 * スロットには作品 ID もページ番号も無いので、本文には名前で鍵を書き、finalize 成功後に
 * サーバーが `ta:page/N` 等へ書き換える。フロント（src/**）からも import されるので Node 依存を入れない。
 *
 *   ta:pending/<slotKey>/f/<fileName>            ファイル丸ごと
 *   ta:pending/<slotKey>/f/<fileName>/e/<entry>  zip / cbz の中の 1 枚（フルパス）
 *   ta:pending/<slotKey>/f/<fileName>/p/<n>      PDF の n ページ目（1 始まり）
 *
 * 位置でなく名前を鍵にするのは、フロントとサーバーでファイルの並びが違い得るため。
 */
import { listMarkdownDestinations, rewriteMarkdownDestinations } from './markdownDestinations';

export type PendingRefTarget =
  { kind: 'file' } | { kind: 'entry'; entryName: string } | { kind: 'page'; page: number };

export interface PendingRef {
  slotKey: string;
  fileName: string;
  target: PendingRefTarget;
}

/** macOS のファイル名は NFD のことがあるため、名前は NFC に揃えて鍵にする */
export function normalizePendingName(name: string): string {
  return name.normalize('NFC');
}

/** encodeURIComponent が残す `!'()*` も厳密にエンコードする（Markdown の宛先の括弧を壊さない） */
function encodeSegment(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/** 不正なパーセントエンコードは null */
function decodeSegment(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export function formatPendingRef(ref: PendingRef): string {
  const base = `ta:pending/${encodeSegment(ref.slotKey)}/f/${encodeSegment(normalizePendingName(ref.fileName))}`;
  switch (ref.target.kind) {
    case 'file':
      return base;
    case 'entry':
      return `${base}/e/${encodeSegment(normalizePendingName(ref.target.entryName))}`;
    case 'page':
      return `${base}/p/${ref.target.page}`;
  }
}

// 各区間は空でなく、format が出す文字（encodeURIComponent 後の非予約文字と `%XX`）だけ。`/ ? #` は入らない
const SEG = '([A-Za-z0-9\\-_.~%]+)';
const PENDING_PATTERN = new RegExp(`^ta:pending/${SEG}/f/${SEG}(?:/(?:e/${SEG}|p/${SEG}))?$`);
const PAGE_PATTERN = /^\d+$/;

/** 完全一致のみ受ける。装飾（クエリ等）・余分な区間・不正なエンコードは null */
export function parsePendingRef(url: string): PendingRef | null {
  const matched = PENDING_PATTERN.exec(url);
  if (!matched) return null;
  const [, rawSlot, rawFile, rawEntry, rawPage] = matched;
  const slotKey = decodeSegment(rawSlot);
  const decodedFile = decodeSegment(rawFile);
  if (slotKey === null || decodedFile === null) return null;
  const fileName = normalizePendingName(decodedFile);

  if (rawEntry !== undefined) {
    const entry = decodeSegment(rawEntry);
    if (entry === null) return null;
    return { slotKey, fileName, target: { kind: 'entry', entryName: normalizePendingName(entry) } };
  }
  if (rawPage !== undefined) {
    if (!PAGE_PATTERN.test(rawPage)) return null;
    const page = Number(rawPage);
    if (!Number.isSafeInteger(page) || page < 1) return null;
    return { slotKey, fileName, target: { kind: 'page', page } };
  }
  return { slotKey, fileName, target: { kind: 'file' } };
}

/** 本文中の未確定参照を書き換える。resolve が null を返した参照はそのまま残す */
export function rewritePendingRefs(
  markdown: string,
  resolve: (ref: PendingRef) => string | null
): string {
  return rewriteMarkdownDestinations(markdown, (destination) => {
    const ref = parsePendingRef(destination);
    return ref ? resolve(ref) : null;
  });
}

/** 本文中の未確定参照を、出現順・重複込みで列挙する */
export function listPendingRefs(markdown: string): PendingRef[] {
  const refs: PendingRef[] = [];
  for (const destination of listMarkdownDestinations(markdown)) {
    const ref = parsePendingRef(destination);
    if (ref) refs.push(ref);
  }
  return refs;
}
