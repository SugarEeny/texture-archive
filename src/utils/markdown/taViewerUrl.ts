import { buildViewerUrl } from '../viewerUrl';
import { findDocumentFile } from '../document/documentFile';
import type { TaRef } from './taRef';
import { locateTaRef, resolveTaRef, type TaResolveContext } from './resolveTaRef';

/**
 * `ta:` 参照を、その作品のビューアーで開く URL へ変える。
 * resolveTaRef が解決できた参照だけを対象にする（実在しないページ / ファイル / 家族外の ID は null）。
 * - ページ参照: `?page=N`（ビューアーも ta:page/N も 1 始まり）
 * - video / voice / audio: `?file=N`（動画・音声ビューアーが開始トラックとして読む）
 * - novel: 文章ビューアーは file クエリを読まず findDocumentFile の 1 本だけ開くため、
 *   参照がその 1 本のときだけ URL を返す
 * - files: ビューアーが無いので null（呼び出し側はダウンロードのまま）
 */
export function taViewerUrl(ref: TaRef, ctx: TaResolveContext): string | null {
  if (!resolveTaRef(ref, ctx)) return null;
  const hit = locateTaRef(ref, ctx);
  if (!hit) return null;
  const { member, inner } = hit;
  if (inner.kind === 'page') return buildViewerUrl(member.id, { page: inner.page });
  switch (member.contentTypeId) {
    case 'video':
    case 'voice':
    case 'audio':
      return buildViewerUrl(member.id, { file: inner.fileIndex });
    case 'novel':
      return findDocumentFile(member.files)?.fileIndex === inner.fileIndex
        ? buildViewerUrl(member.id)
        : null;
    default:
      return null;
  }
}
