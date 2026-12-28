import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { articleFormatOf } from '../../../../server/helpers/contentArticle/articleFormat';
import { findArticleFile } from '../../../../server/helpers/contentArticle/articleFile';
import { useArticleBody } from '../../../hooks/viewer/useArticleBody';
import {
  rememberArticleScroll,
  useArticleScrollRestore
} from '../../../hooks/viewer/useArticleScrollRestore';
import { useHideOnScrollDown } from '../../../hooks/viewer/useHideOnScrollDown';
import { useBrowserBackDismiss } from '../../../hooks/useBrowserBackDismiss';
import { useVariantSwitchNavigation } from '../../../hooks/viewer/useVariantSwitchNavigation';
import { useViewerExitGuard } from '../../../hooks/viewer/useViewerExitGuard';
import { api } from '../../../services/api';
import type { ContentDetail } from '../../../types/ui';
import { buildContentEditUrl } from '../../../utils/contentEditUrl';
import { canEditContent } from '../../../utils/contentDisplay';
import { isDialogKeyEvent } from '../../../utils/dialogKeyGuard';
import { buildTaResolveContext } from '../../../utils/markdown/buildTaResolveContext';
import { formatReleaseDateTime } from '../../../utils/releaseDateTime';
import { resolveVariantMembers } from '../../../utils/variantDisplay';
import { ViewerVariantModal } from '../ViewerVariantModal';
import { ViewerRelationMenu } from '../ViewerRelationMenu';
import { TaViewerLinkContext } from '../../content-article/taViewerLinkContext';
import { ArticleBodyView } from './ArticleBodyView';
import { ArticleTopBar } from './ArticleTopBar';

/**
 * 記事ビューアー（案 V-A）。浮遊バーに題名・元 URL・公開日時を集約し、本文は幅 640px で中央に置く。
 * 進捗・しおり・accessedAt は持たない。
 */
export function ArticleViewerBody({ content }: { content: ContentDetail }) {
  const [variantOpen, setVariantOpen] = useState(false);
  useBrowserBackDismiss(variantOpen, () => setVariantOpen(false));
  const scrollRef = useRef<HTMLDivElement>(null);
  const close = useViewerExitGuard(content.id, variantOpen);
  const selectVariant = useVariantSwitchNavigation(() => setVariantOpen(false));

  useEffect(() => {
    if (variantOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDialogKeyEvent(e)) close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [variantOpen, close]);

  const members = useMemo(
    () => resolveVariantMembers(content.variantGroup, content.id),
    [content.variantGroup, content.id]
  );
  const isChild = content.parentContent !== null;
  const title = isChild
    ? (members.find((m) => m.isActive)?.displayLabel ?? content.label ?? content.title)
    : content.label || content.title;

  const file = useMemo(() => findArticleFile(content.files), [content.files]);
  const format = articleFormatOf(file?.fileName);
  const state = useArticleBody(content.id, file && format === 'md' ? file.fileIndex : null);
  // 作品のビューアーから戻ったとき、押したリンクの位置へ戻す（復元中は浮遊バーの切替を止める）
  const restoringRef = useRef(false);
  useArticleScrollRestore(scrollRef, state.status !== 'loading', restoringRef);
  // 関連作品のメニューを開いている間は、背面がスクロールしてもバーを隠さない
  const [relationOpen, setRelationOpen] = useState(false);
  const { key: locationKey } = useLocation();
  const saveScroll = () => rememberArticleScroll(locationKey, scrollRef.current?.scrollTop ?? 0);
  const barVisible = useHideOnScrollDown(scrollRef, {
    forceVisible: variantOpen || relationOpen,
    suspendRef: restoringRef
  });
  // identity が変わると react-markdown がツリーごと作り直すので固定する
  const ctx = useMemo(() => buildTaResolveContext(content, api.getContentPageUrl), [content]);

  // 子は本体の編集ページの記事タブで開く（ルートは本体の platformType）。本体が記事なら ?article= を付けず本体の編集へ。
  // 本体の platformType が取れない古い応答では自分のものへ落とす
  const platformType = content.parentContent?.platformType ?? content.platformType;
  const editUrl = canEditContent(platformType)
    ? content.parentContent
      ? buildContentEditUrl(content.parentContent.id, platformType, content.id)
      : buildContentEditUrl(content.id, platformType)
    : null;

  return (
    <div
      ref={scrollRef}
      data-testid='article-viewer'
      className='fixed inset-x-0 top-0 h-[var(--app-height)] overflow-y-auto bg-background text-foreground'
    >
      <main className='mx-auto w-full max-w-[640px] px-4 pb-24 pt-[calc(7rem+var(--viewer-safe-top))]'>
        <TaViewerLinkContext.Provider value={true}>
          <ArticleBodyView
            format={format}
            state={state}
            ctx={ctx}
            editUrl={editUrl}
            onClose={close}
          />
        </TaViewerLinkContext.Provider>
      </main>
      <ArticleTopBar
        title={title}
        sourceUrl={content.url}
        releasedLabel={formatReleaseDateTime(content.releaseDate, content.releasedAt)}
        onOpenVariants={members.length > 0 ? () => setVariantOpen(true) : undefined}
        editUrl={editUrl}
        onClose={close}
        hidden={!barVisible}
        relationMenu={
          <ViewerRelationMenu
            content={content}
            saveReturnPosition={saveScroll}
            onOpenChange={setRelationOpen}
          />
        }
      />
      <ViewerVariantModal
        open={variantOpen}
        onOpenChange={setVariantOpen}
        members={members}
        onSelect={selectVariant}
      />
    </div>
  );
}
