// 記事プレビューの採録の参照 `ta:<kind>/<n>` を、描画用に採録の実ファイルへ解決する純関数。
// 追加ページ（rows あり）・/inbox（rows 無し = 印を付けない）・編集ページ（sets 無し = 中立）で共用する。

import type { CollectedRef } from '../../../server/helpers/contentArticle/collectedRefs';
import { articleRefFate, type ArticleRefRow } from './articleRefFate';
import { renderedFormatLabelOf } from './collectedFilePreview';
import { collectedFileUrl } from './collectedRoutes';
import type { CollectedDialogFileSet } from './collectedTypes';

/**
 * ready = 実ファイルで描ける / receiving・imported = その束は今は配信しない /
 * unsupported = 描画に対応しない種類（other）/ missing = 束が無い・範囲外・束の情報自体が無い /
 * rendered = 束は ready だがその位置が psd / clip で、配信口は返さない（取り込むと表示される。
 * ファイル名が分かる束だけ。不明なときは ready のまま描画側の onError で切り替える）
 */
export type CollectedRefPreviewReason =
  | 'ready'
  | 'receiving'
  | 'imported'
  | 'unsupported'
  | 'rendered'
  | 'missing';

export interface CollectedRefPreview {
  /** 配信 URL。reason が ready のときだけ */
  src: string | null;
  reason: CollectedRefPreviewReason;
  /** reason が rendered のときの形式ラベル（「PSD」「CLIP」） */
  formatLabel?: string;
  /** 今の選択では取り込み後に繋がらない（rows を渡したときだけ true になりうる） */
  dropped: boolean;
}

export function resolveCollectedRefPreview(
  ref: CollectedRef,
  sets: readonly CollectedDialogFileSet[] | undefined,
  rows?: readonly ArticleRefRow[]
): CollectedRefPreview {
  const dropped = rows ? typeof articleRefFate(ref, rows) === 'object' : false;
  const set = sets?.find((s) => s.kind === ref.kind);
  if (!set || ref.position > set.fileCount) return { src: null, reason: 'missing', dropped };
  if (set.status !== 'ready') return { src: null, reason: set.status, dropped };
  if (ref.kind === 'other') return { src: null, reason: 'unsupported', dropped };
  const name = ref.kind === 'images' ? set.fileNames?.[ref.position - 1] : undefined;
  const formatLabel = name ? renderedFormatLabelOf(name) : null;
  if (formatLabel) return { src: null, reason: 'rendered', formatLabel, dropped };
  return {
    src: collectedFileUrl(set.collectedId, ref.position - 1, ref.kind),
    reason: 'ready',
    dropped
  };
}
