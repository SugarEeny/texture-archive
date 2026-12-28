import { useNavigate } from 'react-router-dom';
import type { ContentDetail } from '../types/ui';
import { useEnqueueContent } from './useEnqueueContent';
import {
  isArticleContentType,
  isAudioContentType,
  isImageContentType,
  isTextContentType,
  isVideoContentType
} from '../utils/contentTypeGroups';
import { buildViewerUrl } from '../utils/viewerUrl';
import { findDocumentFile } from '../utils/document/documentFile';

export interface DetailReadActions {
  /** 主ボタンを押せるか。押せない＝ビューアー対応の実体も記事も無い */
  canRead: boolean;
  /** 主ボタンの文言（種別と再開可否で変わる） */
  primaryLabel: string;
  /** 途中まで進んでいるか。「最初から」を出すかの判断にも使う */
  isResume: boolean;
  /** 「最初から」を出すか（時間物で途中まで進んでいるときだけ） */
  showRestart: boolean;
  /** 「キューに追加」を出すか */
  showAddToQueue: boolean;
  read: () => void;
  readFromStart: () => void;
  enqueue: () => void;
}

/**
 * 詳細ページの「読む / 再開 / 最初から / キューに追加」の判断と遷移。
 *
 * **どこへ飛ぶかは種別ごとに違う。** 画像は `?page=`、音声の複数トラックは `?file=&t=`、
 * 動画と文章は進捗から自動復帰するのでクエリ無し、実体を持たない作品（Web小説など）は
 * 家族の先頭の記事の子へ。分岐が6通りあり、ボタンの見た目と一緒に置くと**どちらを直しているのか
 * 分からなくなる**ので切り離した。
 *
 * **バリアントを選んでいる間はその実体をそのまま開く。** `childVariants` は進捗を持たず、
 * 親の進捗で再開位置を決めると別の作品のページ番号を指す。
 *
 * **記事はビューアーで開ける作品を横取りしない。** 他に読む手段が無いときだけ、
 * 家族の記事の子（記事は作品）の先頭をビューアーで開く。
 */
export function useDetailReadActions(
  content: ContentDetail,
  selectedId?: number
): DetailReadActions {
  const navigate = useNavigate();
  const { enqueueFromDetail, canEnqueue } = useEnqueueContent();

  const savedProgress = content.progress.find((p) => p.fileIndex === 0);
  const isVideo = isVideoContentType(content.contentTypeId);
  const isAudio = isAudioContentType(content.contentTypeId);
  // 音声は最後に聴いたトラック（max fileIndex）の進捗から再開する（カードの複数ファイル動画と同型）
  const audioLastProgress =
    isAudio && content.progress.length > 0
      ? content.progress.reduce((a, b) => (b.fileIndex > a.fileIndex ? b : a))
      : null;
  // 文章は epub / txt ファイルを持つもののみビューアー対応（Web小説等ファイル無しは非対応）
  const isText = isTextContentType(content.contentTypeId) && !!findDocumentFile(content.files);
  // 記事（.md を持つ作品形式）は本文が無くてもビューアーが案内を出すので常に開ける
  const isArticle = isArticleContentType(content.contentTypeId);
  const canOpenViewer =
    isArticle ||
    isVideo ||
    isText ||
    (isAudio && content.files.length > 0) ||
    (isImageContentType(content.contentTypeId) && content.totalPages > 0);
  // 本体が読めない形式（ビューアー非対応）でも家族に記事の子がいれば、その先頭が読む対象になる。
  // 本体が読めるときは本体を開く（記事が横取りしない）
  const familyArticle = canOpenViewer
    ? undefined
    : content.variantGroup.find(
        (m) => m.id !== content.id && isArticleContentType(m.contentTypeId)
      );
  const canRead = canOpenViewer || !!familyArticle;
  const isResume = isAudio
    ? audioLastProgress != null && audioLastProgress.position > 0
    : !!savedProgress && savedProgress.position > 1;

  const targetId = selectedId ?? content.id;
  const isVariantSelected = targetId !== content.id;

  const read = () => {
    if (isVariantSelected) {
      navigate(buildViewerUrl(targetId));
      return;
    }
    if (familyArticle) {
      navigate(buildViewerUrl(familyArticle.id));
      return;
    }
    if (isText) {
      // 文章は進捗（文字オフセット）から自動復帰する
      navigate(buildViewerUrl(content.id));
    } else if (isAudio) {
      // 複数トラックは per-file 進捗で再開、単一は useVideoProgress の自動再開に任せる
      if (audioLastProgress && content.files.length > 1) {
        navigate(
          buildViewerUrl(content.id, {
            file: audioLastProgress.fileIndex,
            t: audioLastProgress.position
          })
        );
      } else {
        navigate(buildViewerUrl(content.id));
      }
    } else if (isVideo) {
      // 動画は useVideoProgress が自動再開するため ?page= 不要
      navigate(buildViewerUrl(content.id));
    } else {
      navigate(buildViewerUrl(content.id, isResume ? { page: savedProgress!.position } : {}));
    }
  };

  // ?restart=1 で useVideoProgress の自動再開をスキップして先頭から再生
  const readFromStart = () => navigate(buildViewerUrl(targetId, { restart: true }));

  return {
    canRead,
    primaryLabel:
      isVideo || isAudio ? (isResume ? '続きから' : '再生') : isResume ? '再開' : '読む',
    isResume,
    showRestart: (isVideo || isAudio) && isResume,
    showAddToQueue: canEnqueue(content.contentTypeId, content.files.length),
    read,
    readFromStart,
    enqueue: () => enqueueFromDetail(content)
  };
}
