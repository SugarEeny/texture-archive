import {
  isArticleContentType,
  isAudioContentType,
  isImageContentType,
  isTextContentType,
  isVideoContentType
} from './contentTypeGroups';
import { buildViewerUrl } from './viewerUrl';
import type { CardActiveItem } from './cardActiveItem';

/**
 * 一覧カードのアイテム（本体 or バリアント）を「続きから」開く際の遷移先 URL を返す。
 * ビューアー非対応（files / ファイルを持たない Web小説）は詳細ページへ落とす。
 * 記事（article）は切り替えたバリアントが記事でもビューアーへ行く。
 * カードのサムネクリックとバリアント一覧モーダルの双方から使う。
 */
export function resolveCardItemUrl(active: CardActiveItem): string {
  const isTimedMedia =
    isVideoContentType(active.contentTypeId) || isAudioContentType(active.contentTypeId);

  if (isTimedMedia) {
    // 複数ファイル動画/音声は per-file 進捗で再開する。
    // 単一ファイルは useVideoProgress / 音声プレイヤーが自動再開するため URL パラメータ不要
    if (
      active.fileCount > 1 &&
      active.lastReadFileIndex != null &&
      active.lastReadPosition != null
    ) {
      return buildViewerUrl(active.id, {
        file: active.lastReadFileIndex,
        t: active.lastReadPosition
      });
    }
    return buildViewerUrl(active.id);
  }

  if (isImageContentType(active.contentTypeId)) {
    const hasProgress = active.lastReadPosition != null && active.lastReadPosition > 1;
    return hasProgress
      ? buildViewerUrl(active.id, { page: active.lastReadPosition! })
      : buildViewerUrl(active.id);
  }

  // 文章（epub/txt）は進捗（文字オフセット）から自動復帰するため URL パラメータ不要。
  // ファイルを持たない novel（Web小説）はビューアー非対応
  if (isTextContentType(active.contentTypeId) && active.fileCount > 0) {
    return buildViewerUrl(active.id);
  }

  // 記事は本文が無くてもビューアーが案内（編集への導線）を出すので、常にビューアーへ送る
  if (isArticleContentType(active.contentTypeId)) return buildViewerUrl(active.id);

  return `/contents/${active.id}`;
}
