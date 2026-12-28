import type { DocumentModel } from './documentModel';
import { buildFullText } from './offsetIndex';

export interface SearchHit {
  offset: number;
  end: number;
  /** 前後文脈（ヒット一覧のプレビュー用） */
  context: string;
}

const DEFAULT_MAX = 200;
const CONTEXT_RADIUS = 12;

/**
 * 作品全文からクエリのヒット位置（グローバル文字オフセット）を返す。
 * NFC 正規化を両側に適用する（docs/lessons.md: NFD/NFC 不一致の罠）。
 * パーサが本文を NFC 正規化済みのためオフセットは正準形と一致する。
 */
export function searchDocument(
  model: DocumentModel,
  query: string,
  maxResults = DEFAULT_MAX
): SearchHit[] {
  const needle = query.normalize('NFC').trim();
  if (needle.length === 0) return [];
  const haystack = buildFullText(model.blocks).normalize('NFC');

  const hits: SearchHit[] = [];
  let from = 0;
  while (hits.length < maxResults) {
    const at = haystack.indexOf(needle, from);
    if (at === -1) break;
    const context = haystack
      .slice(Math.max(0, at - CONTEXT_RADIUS), at + needle.length + CONTEXT_RADIUS)
      .replace(/\n/g, ' ');
    hits.push({ offset: at, end: at + needle.length, context });
    from = at + needle.length;
  }
  return hits;
}
