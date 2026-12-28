import type { ContentDetailBookmark, ContentDetailFile } from '../../types/ui';
import { fileDisplayName } from '../../utils/fileDisplayName';
import {
  isImageContentType,
  isTextContentType,
  isVideoContentType,
  isAudioContentType
} from '../../utils/contentTypeGroups';
import { buildViewerUrl } from '../../utils/viewerUrl';
import { formatMs } from '../../utils/progressLabel';
import { api } from '../../services/api';

/**
 * ブックマーク1件を、種別に依らない「カードに出せる形」へ直す。
 *
 * **種別ごとに位置の意味が違う**（画像=ページ / 動画・音声=ミリ秒 / 文章=文字オフセット）。
 * サムネの取り方も遷移先のクエリもそこで分かれるので、判断をここに集める。
 */
export interface BookmarkCard {
  id: number;
  /** 箱の左上に出すチップ。`p.24` / `12:34`。chipIcon のときは読み上げ名（画面にはアイコンだけ出す） */
  chip: string;
  /** チップを文字でなくブックマークのアイコンで出す（曲単体・文章。位置が人の読める数でないもの） */
  chipIcon: boolean;
  /** キャプション1行目。コメントが無ければファイル名、それも無ければ位置 */
  title: string;
  /** キャプション2行目（作成日） */
  subtitle: string | null;
  /** サムネの URL。取れない種別は null（種別プレースホルダに落ちる） */
  thumbUrl: string | null;
  /** 押したときの遷移先 */
  href: string;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

export function toBookmarkCard(
  bookmark: ContentDetailBookmark,
  opts: { contentId: number; contentTypeId: string; files: ContentDetailFile[] }
): BookmarkCard {
  const { contentId, contentTypeId, files } = opts;
  const isImage = isImageContentType(contentTypeId);
  const isTimed = isVideoContentType(contentTypeId) || isAudioContentType(contentTypeId);
  const isText = isTextContentType(contentTypeId);
  const targetFile = files.find((f) => f.fileIndex === bookmark.fileIndex);
  const fileName = targetFile ? fileDisplayName(targetFile) : null;

  let chip: string;
  let chipIcon = false;
  let href: string;
  let thumbUrl: string | null = null;

  if (isImage) {
    chip = `p.${bookmark.positionStart}`;
    href = buildViewerUrl(contentId, { page: bookmark.positionStart });
    // 一覧に並べるので原寸ではなく thumb を要求する（cbz の 1.8MB を4列ぶん取りに行かない）
    thumbUrl = api.getContentPageUrl(contentId, bookmark.positionStart, 'thumb');
  } else if (isTimed && bookmark.kind === 'file') {
    // 曲単体は時刻を持たない。その曲の頭から鳴らす
    chip = '曲全体';
    chipIcon = true;
    href = buildViewerUrl(contentId, { file: bookmark.fileIndex, t: 0, seek: true });
  } else if (isTimed) {
    chip =
      bookmark.positionEnd != null
        ? `${formatMs(bookmark.positionStart)}-${formatMs(bookmark.positionEnd)}`
        : formatMs(bookmark.positionStart);
    href = buildViewerUrl(contentId, {
      file: bookmark.fileIndex,
      t: bookmark.positionStart,
      seek: true
    });
    // 動画はフレームを切り出せる。音声にフレームは無いので種別プレースホルダのまま
    if (isVideoContentType(contentTypeId)) {
      thumbUrl = api.getVideoFrameUrl(contentId, bookmark.fileIndex, bookmark.positionStart);
    }
  } else if (isText) {
    // 位置は文字オフセット。人が読める数ではないので、そのまま出さずアイコンだけにする
    chip = 'ブックマーク';
    chipIcon = true;
    href = buildViewerUrl(contentId, { pos: bookmark.positionStart });
  } else {
    chip = String(bookmark.positionStart);
    href = buildViewerUrl(contentId, { file: bookmark.fileIndex });
  }

  return {
    id: bookmark.id,
    chip,
    chipIcon,
    title: bookmark.comment || fileName || chip,
    subtitle: formatDate(bookmark.createdAt) || null,
    thumbUrl,
    href
  };
}
