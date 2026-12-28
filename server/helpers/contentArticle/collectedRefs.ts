/**
 * 記事 Markdown 内の採録の参照 `ta:<kind>/<n>` の読み取りと書き換え（純関数）。
 * 取り込み時に作品側の参照（`ta:page/N` 等）へ置き換えるために使う。
 * 宛先の走査は markdownDestinations.ts に切り出してある。
 */

import { rewriteMarkdownDestinations } from './markdownDestinations';

export const COLLECTED_REF_KINDS = ['images', 'audio', 'video', 'other'] as const;
export type CollectedRefKind = (typeof COLLECTED_REF_KINDS)[number];
/** position は束の中の 1 始まりの位置 */
export interface CollectedRef {
  kind: CollectedRefKind;
  position: number;
}

/** 装飾（クエリ等）は受けない。`taRef.ts` の parseTaRef と同じ流儀 */
const COLLECTED_REF_PATTERN = /^ta:(images|audio|video|other)\/(\d+)$/;

/** `ta:images/3` などに完全一致したときだけ返す。それ以外は null */
export function parseCollectedRef(url: string): CollectedRef | null {
  const matched = COLLECTED_REF_PATTERN.exec(url);
  if (!matched) return null;
  const position = Number(matched[2]);
  if (!Number.isSafeInteger(position) || position < 1) return null;
  return { kind: matched[1] as CollectedRefKind, position };
}

type Resolve = (ref: CollectedRef) => string | null;

/** 本文中の採録の参照を書き換える。resolve が null を返した参照はそのまま残す */
export function rewriteCollectedRefs(markdown: string, resolve: Resolve): string {
  return rewriteMarkdownDestinations(markdown, (destination) => {
    const ref = parseCollectedRef(destination);
    return ref ? resolve(ref) : null;
  });
}

/** 本文中の採録の参照を、出現順・重複込みで列挙する */
export function listCollectedRefs(markdown: string): CollectedRef[] {
  const refs: CollectedRef[] = [];
  rewriteCollectedRefs(markdown, (ref) => {
    refs.push(ref);
    return null;
  });
  return refs;
}
