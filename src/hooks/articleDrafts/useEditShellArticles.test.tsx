import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

const api = vi.hoisted(() => ({
  deleteArticleVariant: vi.fn(),
  saveArticleBody: vi.fn(),
  updateArticleMeta: vi.fn(),
  createArticleVariant: vi.fn()
}));
vi.mock('../../services/api', () => ({ api }));

import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import type { ArticleDraft } from '../../utils/articleDrafts/articleDraftSummary';
import type { ArticleDraftsState } from '../../utils/articleDrafts/articleDraftsReducer';
import { EMPTY_ARTICLE_FORM, type ArticleFormState } from '../../utils/articleForm';
import { createMockContentDetail } from '../../test-utils/mockContentDetail';
import type { EditSlotLike } from '../../utils/articleDrafts/insertSources';
import type { FileSlot } from '../../utils/fileUtils';
import type { BeforeEnqueue } from '../addForm/submitContent';
import { articleSaveFailedMessage, useEditShellArticles } from './useEditShellArticles';

const form = (over: Partial<ArticleFormState> = {}): ArticleFormState => ({
  ...EMPTY_ARTICLE_FORM,
  ...over
});
const fresh = (key: string, over: Partial<ArticleFormState> = {}): ArticleDraft => ({
  key,
  articleId: null,
  origin: 'manual',
  collectedId: null,
  form: form({ title: key, body: `本文${key}`, ...over }),
  initial: EMPTY_ARTICLE_FORM,
  target: 'child',
  summary: { label: key },
  removed: false
});
/** 読み込み済みの既存記事（initial と同じ = 未変更） */
const existing = (key: string, articleId: number, over: Partial<ArticleFormState> = {}) => {
  const base = form({ title: key, body: 'b' });
  return {
    ...fresh(key),
    articleId,
    initial: base,
    form: { ...base, ...over }
  } satisfies ArticleDraft;
};
const CONTENT = createMockContentDetail({ id: 7, contentTypeId: 'manga', totalPages: 3 });
const NO_EXISTING: EditSlotLike[] = [];
const NO_NEW: FileSlot[] = [];
const state = (drafts: ArticleDraft[]): ArticleDraftsState => ({ drafts, activeKey: null });

function setup(drafts: ArticleDraft[]) {
  let registered: BeforeEnqueue | null = null;
  const setBeforeEnqueue = vi.fn((fn: BeforeEnqueue | null) => {
    registered = fn;
  });
  const setError = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ArticleDraftsProvider restored={state(drafts)}>{children}</ArticleDraftsProvider>
  );
  const view = renderHook(
    () => ({
      shell: useEditShellArticles({
        setBeforeEnqueue,
        setError,
        content: CONTENT,
        existingSlots: NO_EXISTING,
        newFileSlots: NO_NEW
      }),
      list: useArticleDraftsList()
    }),
    { wrapper }
  );
  return {
    ...view,
    setError,
    setBeforeEnqueue,
    run: () => Promise.resolve(registered!({ contentId: 7 }))
  };
}

beforeEach(() => {
  let id = 100;
  api.deleteArticleVariant.mockReset().mockResolvedValue(undefined);
  api.saveArticleBody.mockReset().mockResolvedValue(undefined);
  api.updateArticleMeta.mockReset().mockResolvedValue(undefined);
  api.createArticleVariant.mockReset().mockImplementation(async () => ({ id: (id += 1) }));
});

describe('useEditShellArticles', () => {
  it('dirty: 変更のある下書き（削除予約を含む）で true、未変更の既存・未読み込みは false', () => {
    expect(setup([existing('A', 1)]).result.current.shell.dirty).toBe(false);
    expect(setup([existing('A', 1, { body: '編集' })]).result.current.shell.dirty).toBe(true);
    expect(setup([{ ...existing('A', 1), removed: true }]).result.current.shell.dirty).toBe(true);
    expect(setup([fresh('N', { title: '', body: '' })]).result.current.shell.dirty).toBe(false);
  });

  it('beforeEnqueue を 1 度登録し、アンマウントで null にする', () => {
    const { setBeforeEnqueue, unmount } = setup([]);
    expect(setBeforeEnqueue).toHaveBeenCalledTimes(1);
    unmount();
    expect(setBeforeEnqueue).toHaveBeenLastCalledWith(null);
  });

  it('削除 → 更新 → 作成を作品の contentId で送る。下書きは編集ページなので空にしない', async () => {
    const { result, run } = setup([
      fresh('N'),
      existing('U', 2, { body: '編集' }),
      { ...existing('D', 3), removed: true }
    ]);
    await act(async () => run());
    expect(api.deleteArticleVariant).toHaveBeenCalledWith(3);
    expect(api.saveArticleBody).toHaveBeenCalledWith(2, '編集');
    expect(api.createArticleVariant.mock.calls[0][0]).toBe(7);
    // 保存済みになり dirty が消える（保存後の遷移を未保存ガードが止めない）
    expect(result.current.shell.dirty).toBe(false);
  });

  it('失敗したら throw し（アップロードを始めさせない）、文言は見出しを「、」で並べる', async () => {
    api.createArticleVariant.mockRejectedValue(new Error('NG'));
    const { run } = setup([fresh('A'), fresh('B')]);
    let thrown: unknown;
    await act(async () => {
      thrown = await run().catch((e: unknown) => e);
    });
    expect((thrown as Error).message).toBe(articleSaveFailedMessage(['A', 'B']));
    expect((thrown as Error).message).toBe(
      '作品情報は保存しましたが、記事「A、B」を保存できませんでした。ファイルのアップロードはまだ始めていません。もう一度「更新する」を押してください'
    );
  });

  it('再度の更新では成功済みを除いて失敗分だけ送る', async () => {
    api.createArticleVariant
      .mockResolvedValueOnce({ id: 101 })
      .mockRejectedValueOnce(new Error('NG'))
      .mockResolvedValueOnce({ id: 102 });
    const { result, run } = setup([fresh('A'), fresh('B')]);
    await act(async () => {
      await run().catch(() => undefined);
    });
    expect(result.current.shell.dirty).toBe(true);
    await act(async () => run());
    expect(api.createArticleVariant).toHaveBeenCalledTimes(3);
    expect(api.createArticleVariant.mock.calls[2][1].label).toBe('B');
    expect(result.current.shell.dirty).toBe(false);
  });

  it('変更が無ければ API を呼ばず throw もしない', async () => {
    const { run } = setup([existing('A', 1)]);
    await expect(run()).resolves.toBeUndefined();
    expect(api.saveArticleBody).not.toHaveBeenCalled();
    expect(api.updateArticleMeta).not.toHaveBeenCalled();
  });

  describe('記事タブ', () => {
    it('開くと先頭の下書きを選ぶ。sections / lookup / taCtx は入力が同じなら同じ参照', () => {
      const { result, rerender } = setup([fresh('A'), fresh('B')]);
      act(() => result.current.shell.tab.openTab());
      expect(result.current.shell.tab.open).toBe(true);
      expect(result.current.list.activeKey).toBe('A');
      const { tab, taCtx } = result.current.shell;
      rerender();
      expect(result.current.shell.tab.sections).toBe(tab.sections);
      expect(result.current.shell.tab.lookup).toBe(tab.lookup);
      expect(result.current.shell.taCtx).toBe(taCtx);
      expect(taCtx.mainContentId).toBe(7);
      expect(taCtx.members[0]).toMatchObject({ id: 7, contentTypeId: 'manga', totalPages: 3 });
    });

    it('記事の検証で落ちたら該当の下書きを選んでタブを開く', () => {
      const { result } = setup([fresh('A'), fresh('B', { body: '' })]);
      act(() => {
        result.current.shell.validateForConfirm();
      });
      expect(result.current.shell.tab.open).toBe(true);
      expect(result.current.list.activeKey).toBe('B');
    });

    it('保存済みのファイルを持つスロットは saved、足すファイルは local の区画になる', () => {
      const slots: EditSlotLike[] = [{ id: 'main', kind: 'existing-main', files: [{}] }];
      const news = [
        {
          id: 'main',
          type: 'main',
          files: [new File(['x'], 'n.png')],
          label: '',
          contentTypeId: ''
        }
      ] as FileSlot[];
      const { result } = renderHook(
        () =>
          useEditShellArticles({
            setError: vi.fn(),
            content: CONTENT,
            existingSlots: slots,
            newFileSlots: news
          }),
        { wrapper: ({ children }) => <ArticleDraftsProvider>{children}</ArticleDraftsProvider> }
      );
      expect(result.current.tab.sections.map((x) => [x.kind, x.slotKey])).toEqual([
        ['saved', 'main'],
        ['local', 'main']
      ]);
    });
  });

  describe('validateForConfirm', () => {
    it('落ちたら false で先頭の問題を setError に出す', () => {
      const { result, setError } = setup([fresh('A', { body: '' })]);
      let ok = true;
      act(() => {
        ok = result.current.shell.validateForConfirm();
      });
      expect(ok).toBe(false);
      expect(setError).toHaveBeenCalledWith('記事「A」: 本文を入力してください');
      expect(result.current.shell.confirmSummary).toBeNull();
    });

    it('本体の本文は検証しない（空にする保存はサーバーが 400 にする）。要約は mainBody で表す', () => {
      const { result, setError } = setup([{ ...existing('M', 7, { body: '' }), target: 'main' }]);
      let ok = false;
      act(() => {
        ok = result.current.shell.validateForConfirm();
      });
      expect(ok).toBe(true);
      expect(setError).not.toHaveBeenCalled();
    });

    it('通れば true で、要約は追加 / 更新 / 削除の見出しだけ（本文を含まない）', () => {
      const long = 'あ'.repeat(5000);
      const { result } = setup([
        fresh('N', { body: long }),
        existing('U', 2, { body: long + 'x' }),
        { ...existing('D', 3), removed: true }
      ]);
      let ok = false;
      act(() => {
        ok = result.current.shell.validateForConfirm();
      });
      expect(ok).toBe(true);
      expect(result.current.shell.confirmSummary).toEqual({
        added: ['N'],
        updated: ['U'],
        removed: ['D'],
        mainBody: false
      });
      expect(JSON.stringify(result.current.shell.confirmSummary)).not.toContain('あ'.repeat(41));
    });
  });
});
