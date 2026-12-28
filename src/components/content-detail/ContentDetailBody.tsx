import { useCallback, useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ContentDetail } from '../../types/ui';
import { useVariantSelection } from '../../hooks/useVariantSelection';
import { DetailSideRail } from './DetailSideRail';
import { DetailHeadline } from './DetailHeadline';
import { DetailVariantTab } from './DetailVariantTab';
import { buildPromoteItems } from './variantCardMeta';
import { useMasterData } from '../../contexts/useMasterData';
import { PromoteToMainDialog } from '../content-family/PromoteToMainDialog';
import { usePromoteToMain } from '../../hooks/contents/usePromoteToMain';
import { AuthContext } from '../../contexts/AuthContext';
import { DetailTabsShell } from './DetailTabsShell';
import { DetailOverviewTab } from './DetailOverviewTab';
import { DetailDescription } from './DetailDescription';
import { DetailFileList } from './DetailFileList';
import { DetailUploadBlockedNotice } from './DetailUploadBlockedNotice';
import { useDetailUploadState } from '../../hooks/useDetailUploadState';
import { DetailFileSourceCard } from './DetailFileSourceCard';
import { DetailBookmarkList } from './DetailBookmarkList';
import { DetailRelatedSeries } from './DetailRelatedSeries';
import { canEditContent } from '../../utils/contentDisplay';
import { canExportComicInfo } from '../../utils/comicInfoExport';
import { ComicInfoPreviewModal } from './ComicInfoPreviewModal';
import { ChangeContentKindDialog } from '../content-kind/ChangeContentKindDialog';
import { buildContentEditUrl } from '../../utils/contentEditUrl';
import { afterModalRewind } from '../../utils/modalHistoryStack';
import { useContentRelations } from '../../hooks/relations/useContentRelations';
import { relationsForTab } from '../../utils/contentRelationDisplay';
import { NextWorkCard } from './NextWorkCard';
import { DetailRelationList } from './DetailRelationList';
import { ContentRelationDialogs } from './ContentRelationDialogs';
import { DEFAULT_DETAIL_TAB, type DetailTabId } from '../../utils/contentDetailTabs';

/**
 * 詳細ページの本体。content が確定してから描画されるので、
 * バリアント切替やアーカイブ取得のフックを条件分岐なしで呼べる。
 *
 * **シリーズもタブに入れる。** 以前はページ下部のカルーセルに置いていたが、
 * 左右の矢印が `onClick` を持たない飾りで、スクロールバーも出していなかった。
 * タブの数が作品ごとに増減する形にしたので、無い作品ではタブごと消える。
 *
 * **アーカイブの中身はここで取らない。** 一覧はファイル名の拡張子だけでアーカイブかどうかを
 * 判断でき、中身が要るのは「ドリルダウンで開いたその1件」だけ（DetailArchiveEntryPanel）。
 * 従来は詳細を開いた瞬間に全 cbz を開いており、248ファイルの作品では
 * サーバが 248 個の ZipReader を同時に立てて約1.3MB を返していた。
 */
export function ContentDetailBody({ content }: { content: ContentDetail }) {
  const navigate = useNavigate();
  const variant = useVariantSelection(content);
  // タブの状態はここが持つ。左レールの「表示中のバリアント」から
  // バリアントタブを開けるようにするため（DetailTabsShell の中に閉じない）
  const [tab, setTab] = useState<DetailTabId>(DEFAULT_DETAIL_TAB);
  // アップロード中・finalize 中はファイルを読む口がサーバーで止まる。ファイル / バリアントのタブは理由だけ出す
  const uploadBlocked = useDetailUploadState(content).phase !== null;
  // 編集画面を持つプラットフォームだけが編集可
  const canEdit = canEditContent(content.platformType);
  // ComicInfo.xml のプレビューは cbz を 1 つ持つ漫画 / CG 集でだけ ⋮ に出す。
  // モーダルはメニューの中に置かない（閉じるとアンマウントされて即座に消えるため）
  const [comicInfoOpen, setComicInfoOpen] = useState(false);
  const canShowComicInfo = canExportComicInfo(content);
  // 本体にする（バリアントのカード）は編集できる管理者だけ。Provider が無い描画（テスト）では出さない
  const isAdmin = useContext(AuthContext)?.isAdmin ?? false;
  const onPromoted = useCallback(
    (result: { mainId: number }) => navigate(`/contents/${result.mainId}`, { replace: true }),
    [navigate]
  );
  // 作品の種類を変える（⋮）は本体を編集できる管理者だけ。バリアントの種類は本体に従う。
  // ダイアログは ComicInfo と同じくメニューの外に置く
  const [kindOpen, setKindOpen] = useState(false);
  const canChangeKind = canEdit && isAdmin && !content.parentContent;
  const onKindChanged = useCallback(
    (result: { id: number; platformType: ContentDetail['platformType'] }) => {
      // 閉じたダイアログの履歴を巻き戻してから移る（先に移ると巻き戻しが遷移先を打ち消す）
      setKindOpen(false);
      afterModalRewind(() => navigate(buildContentEditUrl(result.id, result.platformType)));
    },
    [navigate]
  );
  // 「続きの作品」カードと関連タブが同じ値を見るので、関連付けの状態はここに 1 つだけ置く
  const relations = useContentRelations(content);
  const relationActions = isAdmin
    ? {
        onEdit: relations.openEdit,
        onReplace: relations.openReplace,
        onRemove: relations.removal.request
      }
    : undefined;
  const promote = usePromoteToMain({ onPromoted });
  const { open: openPromote } = promote;
  const { contentTypes } = useMasterData();
  const handlePromote = useCallback(
    (id: number) => {
      const typeNameOf = (typeId: string) =>
        contentTypes.find((t) => t.id === typeId)?.name ?? typeId;
      openPromote({ targetId: id, items: buildPromoteItems(content, typeNameOf) });
    },
    [openPromote, content, contentTypes]
  );

  return (
    // 左右の余白を決めるのはこの1箇所だけ。中の要素は幅を制限してよいが
    // パディングは持たない（docs/design_system.md §3.2「ページの左端は1本しかない」）
    <div className='mx-auto w-full max-w-[1400px] space-y-8 px-8 py-10'>
      {/* 境界は lg（AppLayout の isNarrowMode と同じ 1024px）。
          狭い画面は「サムネ | 見出し」「操作（全幅）」「タブ（全幅）」の3段。
          何の作品かをファーストビューに入れるため、サムネを 140px まで落として
          見出しを横へ置く。lg 以上は左レール（sticky）+ 右カラムの2列に戻る。
          h-full を使わないので、スクロールは #main-scroll-container が持ったまま。

          **`grid-rows-[auto_1fr]` が要る。** レールは lg で2行を跨ぐので、レールの高さが
          右カラムの合計より大きいと余りが両方の行へ均等に配られ、1行目（見出し）が伸びて
          タブバーが下がる。中身の短いタブほどよく下がり、実測で最大 65px 動いていた。
          1行目を見出しの高さに固定すれば、余りは2行目（タブの中身）が吸う */}
      <div className='grid grid-cols-[8.75rem_1fr] items-start gap-x-4 gap-y-5 lg:grid-cols-[20rem_1fr] lg:grid-rows-[auto_1fr] lg:gap-x-8'>
        <DetailSideRail
          content={content}
          selectedId={variant.selectedId}
          onOpenVariants={() => setTab('variants')}
          belowProgress={
            relations.nextWork && (
              <NextWorkCard nextWork={relations.nextWork} actions={relationActions} />
            )
          }
        />
        {/* 見出しはタブの上に置く。タブを切り替えても作品名が消えない */}
        <div className='col-start-2 row-start-1 min-w-0'>
          <DetailHeadline
            content={content}
            onEdit={
              canEdit
                ? () => navigate(`/contents/${content.id}/edit/${content.platformType}`)
                : undefined
            }
            onShowComicInfo={canShowComicInfo ? () => setComicInfoOpen(true) : undefined}
            onChangeKind={canChangeKind ? () => setKindOpen(true) : undefined}
            onAddRelation={isAdmin ? relations.openAdd : undefined}
          />
          {canChangeKind && (
            <ChangeContentKindDialog
              detail={content}
              open={kindOpen}
              onOpenChange={setKindOpen}
              onChanged={onKindChanged}
            />
          )}
        </div>
        {canShowComicInfo && (
          <ComicInfoPreviewModal
            open={comicInfoOpen}
            onOpenChange={setComicInfoOpen}
            contentId={content.id}
          />
        )}
        {isAdmin && <ContentRelationDialogs controller={relations} />}
        <PromoteToMainDialog
          request={promote.request}
          submitting={promote.submitting}
          error={promote.error}
          failedCount={promote.failedCount}
          onConfirm={promote.confirm}
          onClose={promote.close}
        />
        <div className='col-span-2 row-start-3 min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-2'>
          <DetailTabsShell
            source={{ ...content, relations: relations.relations, nextWork: relations.nextWork }}
            requested={tab}
            onRequest={setTab}
            render={{
              info: (
                <div className='space-y-10'>
                  <DetailDescription content={content} />
                  <DetailOverviewTab content={content} />
                </div>
              ),
              variants: uploadBlocked ? (
                <DetailUploadBlockedNotice />
              ) : (
                <DetailVariantTab
                  content={content}
                  selectedId={variant.selectedId}
                  onSelectVariant={variant.select}
                  onPromote={canEdit && isAdmin ? handlePromote : undefined}
                />
              ),
              files: uploadBlocked ? (
                <DetailUploadBlockedNotice />
              ) : content.fileSource ? (
                <DetailFileSourceCard fileSource={content.fileSource} />
              ) : (
                <DetailFileList
                  contentId={variant.selectedId}
                  files={variant.activeFiles}
                  progress={variant.activeProgress}
                  contentTypeId={variant.activeContentTypeId}
                />
              ),
              bookmarks: (
                <DetailBookmarkList
                  bookmarks={content.bookmarks}
                  files={content.files}
                  contentId={content.id}
                  contentTypeId={content.contentTypeId}
                />
              ),
              relations: (
                <DetailRelationList
                  relations={relationsForTab(relations.relations, relations.nextWork)}
                  actions={relationActions}
                  onAdd={isAdmin ? relations.openAdd : undefined}
                />
              ),
              series: (
                <DetailRelatedSeries
                  items={content.relatedSeries}
                  seriesId={content.seriesId}
                  seriesTitle={content.seriesTitle}
                  currentId={content.id}
                />
              )
            }}
          />
        </div>
      </div>
    </div>
  );
}
