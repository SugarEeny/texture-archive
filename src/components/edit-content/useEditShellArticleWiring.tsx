import { useCallback, useMemo } from 'react';
import { useEditShellArticles } from '../../hooks/articleDrafts/useEditShellArticles';
import { useSlotLabels } from '../../hooks/articleDrafts/useSlotLabels';
import { withSlotLabels } from './confirm/withSlotLabels';
import { useOpenArticleFromParam } from '../../hooks/articleDrafts/useOpenArticleFromParam';
import { describeEditSlots } from '../../utils/articleDrafts/describeSlotFiles';
import { withArticleDiff } from '../../utils/articleDrafts/withArticleDiff';
import type { FileSlot } from '../../utils/fileUtils';
import type { ContentDetail } from '../../types/ui';
import { useEditShellTabList } from './useEditShellTabList';
import { CompactContentCard } from '../add-content/CompactContentCard';
import { ArticleFooterNote } from '../add-content/ArticleFooterNote';
import { ArticleDraftEditor } from '../content-article/ArticleDraftEditor';
import { ArticleInsertPanel } from '../content-article/ArticleInsertPanel';
import { MainArticleBodyPanel } from '../add-content/main-article/MainArticleBodyPanel';
import { MainArticleFileRow } from '../add-content/main-article/MainArticleFileRow';
import { MainArticleSegment } from '../add-content/main-article/MainArticleSegment';
import { formatSize } from '../../utils/fileUtils';
import { useEditMainArticle } from './useEditMainArticle';
import type {
  EditContentShellProps,
  EditShellFormLike,
  EditShellPageLike,
  EditShellSlotsLike
} from './EditContentShellTypes';

const NO_SLOTS: FileSlot[] = [];
/** 編集ページには採録の束が無い。束の無い参照は「採録に無い」と断定せず中立に言う */
const NEUTRAL_COLLECTED_VIEW = { neutralMissing: true } as const;

/**
 * 編集ページの記事まわりの配線（Shell の行数を増やさないためここに集める）。
 * 一覧側の Context だけを読むので、打鍵では再レンダーされない。
 * - diff: 作品の差分に記事の差分を足したもの（更新ボタンの有効・未保存ガード・確認モーダル）
 * - panelPage: 確認を開く前に記事を検証し、作品側の検証で落ちたら記事タブを閉じてからスクロールする
 * - articleTab / articlePanel / footerLeading / compactCard: 記事タブ（案 B）の左列・右パネル・フッター
 */
export function useEditShellArticleWiring({
  form,
  slots,
  page,
  contentDiff
}: {
  form: EditShellFormLike;
  slots: EditShellSlotsLike;
  page: EditShellPageLike;
  contentDiff: EditContentShellProps['diff'];
}) {
  // EditShellFormLike は作品を必要な部分だけに絞った型。実体は ContentDetail
  const content = form.content as unknown as ContentDetail;
  // タブ行のタブ一覧。挿入元の区画名もここから引き、Shell のタブ行へも同じものを渡す
  const tabs = useEditShellTabList({ slots });
  const labelOf = useSlotLabels(tabs);
  const articles = useEditShellArticles({
    setBeforeEnqueue: page.setBeforeEnqueue,
    setError: form.setError,
    content,
    existingSlots: slots.existingSlots,
    newFileSlots: slots.allNewFileSlots ?? NO_SLOTS,
    labelOf
  });
  const { tab, validateForConfirm } = articles;
  // 本体が記事のとき（案 B-a）。本体のタブを見ている間だけ「情報 / 本文」を出す
  const main = useEditMainArticle({
    isArticle: content.contentTypeId === 'article',
    onMainTab: !slots.selectedVariantFileSlot && !tab.open
  });
  // 記事の挿入元（左列）を出している間: 子の記事のタブ / 本体の「本文」
  const insertMode = tab.open || main.bodyActive;
  // `?article=<id>` / `?article=new` で記事タブを開く（Router の外で使う useEditShellArticles には置かない）
  useOpenArticleFromParam(tab.openTab);

  // 名前の無いバリアントは、確認モーダルでもタブ行と同じ variantN で出す
  const diff = useMemo(
    () =>
      withSlotLabels(
        withArticleDiff(contentDiff, articles.dirty, articles.confirmSummary),
        labelOf,
        slots.existingSlots
      ),
    [contentDiff, articles.dirty, articles.confirmSummary, labelOf, slots.existingSlots]
  );
  const panelPage = useMemo(
    () => ({
      ...page,
      handleOpenConfirm: (onScroll: () => void) => {
        if (!validateForConfirm()) return;
        page.handleOpenConfirm(() => tab.scrollWhenClosed(onScroll));
      }
    }),
    [page, validateForConfirm, tab]
  );

  const { addNewVariantSlot } = slots;
  const { closeTab } = tab;
  // タブ行の「+」の「差分を追加」と同じ処理
  const handleAddVariant = useCallback(() => {
    addNewVariantSlot();
    closeTab();
  }, [addNewVariantSlot, closeTab]);
  const articleTab = useMemo(
    () => ({
      count: tab.count,
      active: insertMode,
      onSelect: () => tab.openTab(),
      onLeave: tab.closeTab,
      body: <ArticleInsertPanel sections={tab.sections} onAddVariant={handleAddVariant} />
    }),
    [tab, insertMode, handleAddVariant]
  );

  // エディタは子の記事と本体の「本文」で同じ部品。本体は元 URL・公開日時の欄を出さない
  const editor = (hideSourceFields: boolean) => (
    <ArticleDraftEditor
      contentId={content.id}
      ctx={articles.taCtx}
      lookup={tab.lookup}
      collectedView={NEUTRAL_COLLECTED_VIEW}
      hideSourceFields={hideSourceFields}
    />
  );
  const { setView } = main;
  const handleEditInfo = useCallback(() => setView('info'), [setView]);
  let articlePanel;
  if (tab.open) articlePanel = editor(false);
  else if (main.bodyReady) {
    articlePanel = (
      <MainArticleBodyPanel title={form.title} showIssue={false} onEditInfo={handleEditInfo}>
        {editor(true)}
      </MainArticleBodyPanel>
    );
  }
  const compact = insertMode
    ? {
        title: form.title,
        thumbnailPreview: page.thumbnailPreview,
        ...describeEditSlots({
          existingSlots: slots.existingSlots,
          newFileSlots: slots.allNewFileSlots ?? NO_SLOTS,
          newVariantCount: slots.newVariantSlots.length
        })
      }
    : undefined;
  const mdSize = content.files[0]?.fileSize;
  return {
    tab,
    tabs,
    applyCollectedDrafts: articles.applyCollectedDrafts,
    diff,
    panelPage,
    articleTab,
    articlePanel,
    footerLeading: insertMode ? (
      <ArticleFooterNote unsaved={articles.dirty} note={false} />
    ) : undefined,
    compactCard: compact ? <CompactContentCard {...compact} /> : undefined,
    /** SP のファイルのシートを挿入元にする間だけ渡す */
    sheetSections: insertMode ? tab.sections : undefined,
    /** 右パネルの最上部の「情報 / 本文」 */
    topSlot: main.active ? (
      <MainArticleSegment view={main.view} onChange={main.setView} bodyUnsaved={main.bodyUnsaved} />
    ) : undefined,
    /** 左列のファイル一覧の代わり（本体が記事の「情報」）。保存済みの `.md` の行 */
    fileArea:
      main.active && main.view === 'info' ? (
        <MainArticleFileRow sizeLabel={mdSize == null ? '保存済み' : formatSize(mdSize)} />
      ) : undefined
  };
}
