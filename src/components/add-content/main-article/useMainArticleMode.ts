import { useCallback, useEffect, useState } from 'react';
import { useArticleDraftsList } from '../../../contexts/ArticleDraftsContext';
import { isArticleContentType } from '../../../utils/contentTypeGroups';
import { slotHasContent } from '../../../utils/fileSlotContent';
import type { FileSlot } from '../../../utils/fileUtils';
import {
  isMarkdownFile,
  mainBodyIssue,
  readMarkdownFile
} from '../../../utils/articleDrafts/readMarkdownFile';
import type { MainArticleView } from './MainArticleSegment';

interface Params {
  contentTypeId: string;
  setContentTypeId: (v: string) => void;
  title: string;
  setTitle: (v: string) => void;
  setError: (msg: string | null) => void;
  fileSlots: readonly FileSlot[];
  handleFileDrop: (slotId: string, files: FileList | File[]) => unknown;
  setSelectedSlotId: (id: string) => void;
  /** 本体のタブを選んでいて、子の記事のタブは開いていない */
  onMainTab: boolean;
  closeTab: () => void;
}

/**
 * 追加ページで「本体が記事」になる 3 つの経路と、その状態（案 B-a）。
 * - `.md` を本体へドロップ: 本文へ読み込む（アップロードしない）。作品名が空なら先頭の見出しを入れる
 * - 作品形式を手で「記事」にする: 空の本体の下書きを作って「本文」を開く。
 *   前提: ファイルがある本体では互換の絞り込み（useContentTypeAutoSelect）で「記事」が候補に出ないので、
 *   ファイルを外す確認は要らない
 * - 作品形式が記事でなくなったら、本体の下書きは捨てる（保存されない）
 * 本体の下書きは記事の下書き一覧（target: main）に 1 件だけ持つ。タブ行には出ない
 */
export function useMainArticleMode(p: Params) {
  const { contentTypeId, setContentTypeId, fileSlots, onMainTab } = p;
  const { items, activeKey, actions } = useArticleDraftsList();
  const mainItem = items.find((i) => i.target === 'main');
  const mainSlot = fileSlots.find((s) => s.type === 'main');
  const mainHasContent = !!mainSlot && slotHasContent(mainSlot);
  const isArticleType = isArticleContentType(contentTypeId);

  const [view, setView] = useState<MainArticleView>('info');
  const [showIssue, setShowIssue] = useState(false);
  // 作品形式が「記事」へ変わった瞬間に「本文」を開く
  const [prevType, setPrevType] = useState(contentTypeId);
  if (prevType !== contentTypeId) {
    setPrevType(contentTypeId);
    if (isArticleType) setView('body');
  }

  const active = isArticleType && onMainTab;
  const mainKey = mainItem?.key ?? null;

  // 本体の下書きを用意し、本体のタブを見ている間は選択中にしておく（エディタは選択中の下書きを描く）
  useEffect(() => {
    if (active && (mainKey === null || activeKey !== mainKey)) actions.add('main');
  }, [active, activeKey, mainKey, actions]);

  // 記事でなくなったら本体の下書きは捨てる（本文が残ったまま別形式の作品に保存しようとしない）
  const mainDirty = mainItem?.dirty ?? false;
  useEffect(() => {
    if (!isArticleType && mainKey && mainDirty) actions.remove(mainKey);
  }, [isArticleType, mainKey, mainDirty, actions]);

  const { setTitle, setError, title, handleFileDrop } = p;
  const importMarkdown = useCallback(
    async (file: File) => {
      const r = await readMarkdownFile(file);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      const key = actions.add('main');
      actions.edit(key, { body: r.body });
      if (!title.trim() && r.heading) setTitle(r.heading);
      setContentTypeId('article');
      setView('body');
    },
    [actions, title, setTitle, setError, setContentTypeId]
  );

  /** 本体へのドロップ / 選択。.md 1 件で本体にまだ何も無ければ記事の本文として読み、それ以外は今までどおり */
  const onFiles = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 1 && isMarkdownFile(list[0]) && !mainHasContent) {
        void importMarkdown(list[0]);
        return;
      }
      void handleFileDrop('main', list);
    },
    [mainHasContent, importMarkdown, handleFileDrop]
  );

  const { setSelectedSlotId, closeTab } = p;
  /** 確認を開く前の検証。本文が保存できなければ「本文」へ移って理由を出す（確認は開かない） */
  const validate = useCallback((): boolean => {
    if (!isArticleType) return true;
    const body = actions.getDrafts().find((d) => d.target === 'main')?.form?.body ?? '';
    const issue = mainBodyIssue(body);
    setShowIssue(issue !== null);
    if (issue === null) return true;
    setSelectedSlotId('main');
    closeTab();
    setView('body');
    return false;
  }, [isArticleType, actions, setSelectedSlotId, closeTab]);

  const bodyActive = active && view === 'body';
  return {
    active,
    view,
    setView,
    bodyActive,
    /** エディタを描いてよい（本体の下書きが選択中） */
    bodyReady: bodyActive && mainKey !== null && activeKey === mainKey,
    bodyUnsaved: mainDirty,
    showIssue,
    /** 本体が空で、まだ形式も決めていない（作品形式の欄の下に注記を出す） */
    hint: !mainHasContent && !contentTypeId,
    /** 本体のファイルの代わりに入口（ドロップ）を出す */
    showEntry: onMainTab && !isArticleType && !mainHasContent,
    onFiles,
    validate
  };
}
