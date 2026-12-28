import { useEffect, useState } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { ModalBrowserBackDefaultContext } from '../contexts/ModalBrowserBackDefaultContext';
import { useContentDetail } from '../hooks/useContentDetail';
import { prefetchViewerData } from '../utils/viewerPrefetch';
import { useViewerSettings } from '../hooks/viewer/useViewerSettings';
import { ViewerBody } from '../components/viewer/ViewerBody';
import { ViewerErrorScreen } from '../components/viewer/ViewerErrorScreen';
import { VideoViewerBody } from '../components/viewer/video/VideoViewerBody';
import { AudioViewerBody } from '../components/viewer/audio/AudioViewerBody';
import { ArticleViewerBody } from '../components/viewer/article/ArticleViewerBody';
import { DocumentViewerBody } from '../components/viewer/document/DocumentViewerBody';
import { BookmarkListPlaybackLayer } from '../components/bookmarkList/BookmarkListPlaybackLayer';
import { useBookmarkListPlayback } from '../utils/bookmarkListPlaybackStore';
import type { ViewerSurfaceSettings } from '../types/viewer';
import { findDocumentFile } from '../utils/document/documentFile';
import {
  isAudioContentType,
  isImageContentType,
  isTextContentType,
  isVideoContentType
} from '../utils/contentTypeGroups';

const UNSUPPORTED_MESSAGE = 'ビューアー非対応の作品です';

const DEFAULT_SETTINGS: ViewerSurfaceSettings = {
  direction: 'ltr',
  layout: 'single',
  imageGap: 0,
  pageMode: 'paged'
};

/**
 * ビューアーのモーダルは外側のフック（useBrowserBackDismiss）が履歴を積むので、UnifiedModal の
 * 戻るで閉じる既定を切って二重に積まないようにする
 */
export function ContentsReadPage() {
  return (
    <ModalBrowserBackDefaultContext.Provider value={false}>
      <ContentsReadPageBody />
    </ModalBrowserBackDefaultContext.Provider>
  );
}

/**
 * 連続再生の手順ごとにビューアー本体を作り直す鍵。画像（?page は最初の 1 回だけ読む）・小説（?pos）は
 * 同じ作品の中で URL だけ変えても位置が動かないため、手順が変わったら作り直して URL を読み直させる。
 * 鍵は「URL が手順の URL になった」ときに変える。ストアは同期で先に描かれ遷移は後から着くので、
 * ストアだけで変えると古い URL のまま作り直し、画像は今のページを URL へ書き戻して遷移を潰す。
 * 連続再生を終えても最後の鍵を持ち続ける（終えた瞬間に作り直して再生が途切れないように）
 */
function usePlaybackStepKey(): string | undefined {
  const session = useBookmarkListPlayback();
  const { pathname, search } = useLocation();
  const step = session ? session.steps[session.index] : null;
  const current = step && step.url === pathname + search ? `bm-${step.bookmarkId}` : undefined;
  const [kept, setKept] = useState(current);
  // 描画中の派生 state の更新（React の「前の値を覚える」型）
  if (current && current !== kept) setKept(current);
  return current ?? kept;
}

function ContentsReadPageBody() {
  const { id } = useParams<{ id: string }>();
  const numId = Number(id);
  const bodyKey = usePlaybackStepKey();
  return (
    <>
      <ViewerSwitch numId={numId} bodyKey={bodyKey} />
      <BookmarkListPlaybackLayer contentId={numId} />
    </>
  );
}

function ViewerSwitch({ numId, bodyKey }: { numId: number; bodyKey: string | undefined }) {
  // コンテンツ詳細の取得を待たずにビューアー用データを先行フェッチする
  useEffect(() => {
    if (Number.isFinite(numId)) prefetchViewerData(numId);
  }, [numId]);

  const { content, isLoading, error } = useContentDetail(numId);
  const {
    settings,
    update,
    isLoading: settingsLoading
  } = useViewerSettings(content?.contentTypeId ?? '');

  // settings を消費するのは画像 ViewerBody のみ。他タイプは設定取得を待たずに描画する
  if (isLoading || (content && isImageContentType(content.contentTypeId) && settingsLoading))
    return (
      <div className='flex h-[var(--app-height)] items-center justify-center bg-black text-white'>
        読み込み中...
      </div>
    );
  // 取得に失敗した詳細ページへ送り返しても二次エラーになるため、戻り先は一覧（contentId 省略）
  if (error) return <ViewerErrorScreen message={`エラー: ${error}`} />;
  // 実体を別の作品から借りている場合は、その作品のビューアーへ送る。
  // 借り手はファイルを持たないので、ここで開こうとしても読むものが無い。
  // 読書位置やしおりも貸し元側に一本化される
  if (content?.fileSource)
    return <Navigate to={`/contents/${content.fileSource.id}/view`} replace />;
  if (content && isVideoContentType(content.contentTypeId))
    return <VideoViewerBody key={bodyKey} content={content} />;
  if (content && isAudioContentType(content.contentTypeId))
    return <AudioViewerBody key={bodyKey} content={content} />;
  // 記事: .md を持つ作品形式。本文が無い場合の案内もビューアー側が出す
  if (content?.contentTypeId === 'article')
    return <ArticleViewerBody key={bodyKey} content={content} />;
  // 文章（novel）: epub / txt ファイルを持つもののみビューアー対応（Web小説等ファイル無しは非対応表示）
  if (content && isTextContentType(content.contentTypeId)) {
    if (findDocumentFile(content.files))
      return <DocumentViewerBody key={bodyKey} content={content} />;
    return <ViewerErrorScreen message={UNSUPPORTED_MESSAGE} contentId={content.id} />;
  }
  if (!content || !isImageContentType(content.contentTypeId))
    return <ViewerErrorScreen message={UNSUPPORTED_MESSAGE} contentId={content?.id} />;
  if (content.totalPages === 0)
    return <ViewerErrorScreen message='表示できるページがありません' contentId={content.id} />;

  return (
    <ViewerBody
      key={bodyKey}
      content={content}
      settings={settings ?? DEFAULT_SETTINGS}
      updateSettings={update}
    />
  );
}
