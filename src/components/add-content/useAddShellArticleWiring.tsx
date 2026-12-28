import { useCallback, useEffect, useMemo } from 'react';
import { useAddShellArticles } from '../../hooks/articleDrafts/useAddShellArticles';
import { useSlotLabels } from '../../hooks/articleDrafts/useSlotLabels';
import { useAddShellTabList } from './useAddShellTabList';
import { ArticleDraftEditor } from '../content-article/ArticleDraftEditor';
import { ArticleInsertPanel } from '../content-article/ArticleInsertPanel';
import { ArticleFooterNote } from './ArticleFooterNote';
import { ADD_PAGE_TA_CTX } from './addPageTaCtx';
import { ArticleEntryPanel } from './main-article/ArticleEntryPanel';
import { MainArticleBodyPanel } from './main-article/MainArticleBodyPanel';
import { MainArticleFileRow } from './main-article/MainArticleFileRow';
import { MainArticleSegment } from './main-article/MainArticleSegment';
import { useMainArticleMode } from './main-article/useMainArticleMode';
import { buildEditorCollectedRows } from '../../utils/articleDrafts/editorCollectedRows';
import type { CollectedDialogFileSet } from '../../utils/collected/collectedTypes';
import type { AddContentShellProps } from './AddContentShellTypes';

/**
 * 追加ページの記事まわりの配線（Shell の行数を増やさないためここに集める）。
 * useAddShellArticles の戻り（dirty・検証・保存・持ち越し）に、記事タブ（案 B）の左列・右パネル・
 * フッターの JSX を足す。一覧側の Context だけを読むので、打鍵では再レンダーされない
 */
export function useAddShellArticleWiring({
  form,
  files,
  page,
  collectedFileSets
}: Pick<AddContentShellProps, 'form' | 'files' | 'page'> & {
  /** 採録の束（候補があるときだけ）。エディタのプレビューが採録の参照を描くのに使う */
  collectedFileSets?: readonly CollectedDialogFileSet[];
}) {
  // タブ行のタブ一覧。挿入元の区画名もここから引き、Shell のタブ行へも同じものを渡す
  const tabs = useAddShellTabList(files.fileSlots);
  const labelOf = useSlotLabels(tabs);
  const articles = useAddShellArticles({
    setBeforeEnqueue: page.setBeforeEnqueue,
    setError: form.setError,
    fileSlots: files.fileSlots,
    contentTypeId: form.contentTypeId,
    labelOf
  });
  const { tab } = articles;
  // 本体が記事のとき（案 B-a）。本体のタブを見ている間だけ「情報 / 本文」を出す
  const main = useMainArticleMode({
    contentTypeId: form.contentTypeId,
    setContentTypeId: form.setContentTypeId,
    title: form.title,
    setTitle: form.setTitle,
    setError: form.setError,
    fileSlots: files.fileSlots,
    handleFileDrop: files.handleFileDrop,
    setSelectedSlotId: files.setSelectedSlotId,
    onMainTab: page.selectedSlot.type === 'main' && !tab.open,
    closeTab: tab.closeTab
  });
  // 記事の挿入元（左列）を出している間: 子の記事のタブ / 本体の「本文」
  const insertMode = tab.open || main.bodyActive;
  // 採録の参照（ta:images/n）を描く束と行。束が無く、どのスロットにも載っていなければ渡さない（従来どおり）。
  // 打鍵では変わらない（スロット・採録の束が変わったときだけ作り直す）
  const { fileSlots } = files;
  const collectedView = useMemo(() => {
    if (!collectedFileSets && !fileSlots.some((s) => s.collectedFiles)) return null;
    return {
      sets: collectedFileSets,
      rows: buildEditorCollectedRows(fileSlots, collectedFileSets)
    };
  }, [collectedFileSets, fileSlots]);
  const { addVariantSlot } = files;
  const { closeTab } = tab;
  // タブ行の「+」の「差分を追加」と同じ処理
  const handleAddVariant = useCallback(() => {
    addVariantSlot();
    closeTab();
  }, [addVariantSlot, closeTab]);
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

  // 記事が 1 件も無くなったら、本文だけの作品を許可した状態（採録の記事本文を取り込んだとき）を戻す
  const { setAllowEmptyMain } = form;
  const { count } = tab;
  useEffect(() => {
    if (count === 0) setAllowEmptyMain?.(false);
  }, [count, setAllowEmptyMain]);

  // 記事のエディタは子の記事と本体の「本文」で同じ部品。本体は元 URL・公開日時の欄を出さない
  const editor = (hideSourceFields: boolean) => (
    <ArticleDraftEditor
      ctx={ADD_PAGE_TA_CTX}
      lookup={tab.lookup}
      collectedView={collectedView}
      hideSourceFields={hideSourceFields}
    />
  );
  const { validate: validateMain } = main;
  const { validateForConfirm } = articles;
  // 本体の本文が先。落ちたら子の記事の検証へ進まず、確認も開かない
  const validateAll = useCallback(
    () => validateMain() && validateForConfirm(),
    [validateMain, validateForConfirm]
  );
  const { setView } = main;
  const handleEditInfo = useCallback(() => setView('info'), [setView]);
  let fileArea;
  if (main.showEntry) {
    fileArea = <ArticleEntryPanel onFiles={main.onFiles} />;
  } else if (main.active && main.view === 'info') {
    fileArea = <MainArticleFileRow sizeLabel='未アップロード' />;
  }
  let articlePanel;
  if (tab.open) articlePanel = editor(false);
  else if (main.bodyReady) {
    articlePanel = (
      <MainArticleBodyPanel
        title={form.title}
        showIssue={main.showIssue}
        onEditInfo={handleEditInfo}
      >
        {editor(true)}
      </MainArticleBodyPanel>
    );
  }

  return {
    ...articles,
    validateForConfirm: validateAll,
    tabs,
    articleTab,
    articlePanel,
    footerLeading: insertMode ? <ArticleFooterNote unsaved={false} /> : undefined,
    /** SP のファイルのシートを挿入元にする間だけ渡す */
    sheetSections: insertMode ? tab.sections : undefined,
    /** 右パネルの最上部の「情報 / 本文」 */
    topSlot: main.active ? (
      <MainArticleSegment view={main.view} onChange={main.setView} bodyUnsaved={main.bodyUnsaved} />
    ) : undefined,
    /** 左列の下のカード（ファイル一覧）の代わり。無ければ通常のファイル一覧 */
    fileArea,
    /** 作品形式の欄の下の注記を出すか */
    contentTypeHint: main.hint
  };
}
