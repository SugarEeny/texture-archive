import { createContext } from 'react';
import type { PendingRef } from '../../../server/helpers/contentArticle/pendingRefs';

/**
 * 保存前のファイル 1 件（記事の `ta:pending/…` が指す先）。
 * File を持たない束（collectedFiles）のスロットは `ta:images/n` で挿すのでここでは扱わない。
 */
export interface PendingRefSource {
  kind: 'image' | 'video' | 'audio' | 'other';
  /** 手元のファイル。entryName / page があるときは zip・cbz / PDF 本体 */
  file: File;
  /** zip / cbz の中の 1 枚（フルパス） */
  entryName?: string;
  /** PDF の n ページ目（1 始まり） */
  page?: number;
  /** チップ・alt に出す名前 */
  displayName: string;
}

export interface PendingRefPreviewValue {
  /** 手元のファイルを引く。スロットから消えていれば null */
  lookup: (ref: PendingRef) => PendingRefSource | null;
}

/**
 * 記事エディタのプレビューが、保存前の参照を手元のファイルで描くための Context。
 * null（既定）= 記事の画面。保存前の参照は「アップロードされていないファイル」の注記になる
 */
export const PendingRefPreviewContext = createContext<PendingRefPreviewValue | null>(null);
