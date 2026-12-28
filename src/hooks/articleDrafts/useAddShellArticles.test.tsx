import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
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
import type { FileSlot } from '../../utils/fileUtils';
import { EMPTY_ARTICLE_FORM, type ArticleFormState } from '../../utils/articleForm';
import type { BeforeEnqueue } from '../addForm/submitContent';
import { useAddShellArticles } from './useAddShellArticles';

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
const NO_SLOTS: FileSlot[] = [];
const state = (drafts: ArticleDraft[]): ArticleDraftsState => ({ drafts, activeKey: null });

function setup(drafts: ArticleDraft[], withRegister = true, slots: FileSlot[] = NO_SLOTS) {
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
      shell: useAddShellArticles({
        setBeforeEnqueue: withRegister ? setBeforeEnqueue : undefined,
        setError,
        fileSlots: slots,
        contentTypeId: ''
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

describe('useAddShellArticles', () => {
  it('dirty: 空の手書きの下書きは数えず、入力のある下書きで true', () => {
    expect(setup([fresh('A', { title: '', body: '' })]).result.current.shell.dirty).toBe(false);
    expect(setup([fresh('A')]).result.current.shell.dirty).toBe(true);
  });

  it('beforeEnqueue を 1 度登録し、アンマウントで null にする', () => {
    const { setBeforeEnqueue, unmount } = setup([]);
    expect(setBeforeEnqueue).toHaveBeenCalledTimes(1);
    unmount();
    expect(setBeforeEnqueue).toHaveBeenLastCalledWith(null);
  });

  it('保存は作品の contentId で送り、成功したら下書きを空に戻す', async () => {
    const { result, run } = setup([fresh('A'), fresh('B')]);
    await act(async () => run());
    expect(api.createArticleVariant).toHaveBeenCalledTimes(2);
    expect(api.createArticleVariant.mock.calls[0][0]).toBe(7);
    expect(result.current.list.items).toHaveLength(0);
    expect(result.current.shell.failedDialogProps.open).toBe(false);
  });

  it('失敗したら再試行の確認で止まり、「もう一度保存」では失敗分だけ送る', async () => {
    api.createArticleVariant
      .mockResolvedValueOnce({ id: 101 })
      .mockRejectedValueOnce(new Error('サーバーエラー'))
      .mockResolvedValueOnce({ id: 102 });
    const { result, run } = setup([fresh('A'), fresh('B')]);
    let done = false;
    let promise!: Promise<unknown>;
    act(() => {
      promise = run().then(() => {
        done = true;
      });
    });
    await waitFor(() => expect(result.current.shell.failedDialogProps.open).toBe(true));
    expect(done).toBe(false);
    expect(result.current.shell.failedDialogProps.failures).toEqual([
      { key: 'B', heading: 'B', message: 'サーバーエラー' }
    ]);
    act(() => result.current.shell.failedDialogProps.onRetry());
    await act(async () => promise);
    expect(api.createArticleVariant).toHaveBeenCalledTimes(3);
    expect(api.createArticleVariant.mock.calls[2][1].label).toBe('B');
    expect(result.current.list.items).toHaveLength(0);
  });

  it('「記事を保存せず続ける」で resolve し、例外は投げず下書きは空に戻る', async () => {
    api.createArticleVariant.mockRejectedValue(new Error('NG'));
    const { result, run } = setup([fresh('A')]);
    let promise!: Promise<unknown>;
    act(() => {
      promise = run();
    });
    await waitFor(() => expect(result.current.shell.failedDialogProps.open).toBe(true));
    act(() => result.current.shell.failedDialogProps.onSkip());
    await expect(act(async () => promise)).resolves.toBeUndefined();
    expect(result.current.list.items).toHaveLength(0);
    expect(result.current.shell.failedDialogProps.open).toBe(false);
  });

  it('応答待ちの間にアンマウントされたら skip として解決する', async () => {
    api.createArticleVariant.mockRejectedValue(new Error('NG'));
    const { result, run, unmount } = setup([fresh('A')]);
    let resolved = false;
    act(() => {
      void run().then(() => {
        resolved = true;
      });
    });
    await waitFor(() => expect(result.current.shell.failedDialogProps.open).toBe(true));
    unmount();
    await waitFor(() => expect(resolved).toBe(true));
  });

  it('採録由来の本体の下書きは、検証を通り、collectedId を付けて本文を送る', async () => {
    const f = form({ body: '採録の本文' });
    const main: ArticleDraft = {
      ...fresh('M'),
      target: 'main',
      origin: 'collectedPost',
      collectedId: 12,
      form: f,
      initial: f
    };
    const { result, run } = setup([main]);
    let ok = false;
    act(() => {
      ok = result.current.shell.validateForConfirm();
    });
    expect(ok).toBe(true);
    await act(async () => run());
    expect(api.saveArticleBody).toHaveBeenCalledWith(7, '採録の本文', 12);
    expect(api.createArticleVariant).not.toHaveBeenCalled();
  });

  it('本体の下書き（追加ページでは articleId が null）は作った作品の本文として送る', async () => {
    const main: ArticleDraft = { ...fresh('M', { title: '' }), target: 'main' };
    const { result, run } = setup([main]);
    await act(async () => run());
    expect(api.saveArticleBody).toHaveBeenCalledWith(7, '本文M');
    expect(api.createArticleVariant).not.toHaveBeenCalled();
    expect(result.current.list.items).toHaveLength(0);
  });

  it('下書きが無くても例外を投げない（API も呼ばない）', async () => {
    const { run } = setup([]);
    await expect(run()).resolves.toBeUndefined();
    expect(api.createArticleVariant).not.toHaveBeenCalled();
  });

  it('採録由来の記事本文の下書きは、触っていなくても collectedId 付きで作られる', async () => {
    const post: ArticleDraft = {
      ...fresh('P', { body: '本文 ![](ta:images/1)' }),
      origin: 'collectedPost',
      collectedId: 12
    };
    post.initial = post.form;
    const { run } = setup([post]);
    await act(async () => run());
    expect(api.createArticleVariant).toHaveBeenCalledTimes(1);
    expect(api.createArticleVariant.mock.calls[0][1]).toMatchObject({
      body: '本文 ![](ta:images/1)',
      collectedId: 12
    });
  });

  describe('手書きの下書きが採録の参照を含むとき', () => {
    const bundleSlots = [
      {
        id: 'main',
        type: 'main',
        files: [],
        label: '',
        contentTypeId: '',
        collectedFiles: {
          collectedId: 12,
          setId: 1,
          kind: 'images',
          fileCount: 3,
          totalBytes: 1,
          exts: ['jpg'],
          platformName: 'P',
          externalId: 'E'
        }
      }
    ] as FileSlot[];

    it('保存で collectedId を付ける（保存時の本文で判定）', async () => {
      const { run } = setup([fresh('A', { body: '本文 ![](ta:images/2)' })], true, bundleSlots);
      await act(async () => run());
      expect(api.createArticleVariant.mock.calls[0][1]).toMatchObject({ collectedId: 12 });
    });

    it('本文から参照を消していれば付けない', async () => {
      const { run } = setup([fresh('A', { body: '参照なし' })], true, bundleSlots);
      await act(async () => run());
      expect(api.createArticleVariant.mock.calls[0][1]).not.toHaveProperty('collectedId');
    });
  });

  describe('記事タブ', () => {
    it('開くと選択中の下書きが無ければ先頭を選ぶ。閉じられる', () => {
      const { result } = setup([fresh('A'), fresh('B')]);
      expect(result.current.shell.tab.open).toBe(false);
      act(() => result.current.shell.tab.openTab());
      expect(result.current.shell.tab.open).toBe(true);
      expect(result.current.list.activeKey).toBe('A');
      act(() => result.current.shell.tab.closeTab());
      expect(result.current.shell.tab.open).toBe(false);
    });

    it('記事の検証で落ちたら該当の下書きを選んでタブを開く', () => {
      const { result } = setup([fresh('A'), fresh('B', { body: '' })]);
      act(() => {
        result.current.shell.validateForConfirm();
      });
      expect(result.current.shell.tab.open).toBe(true);
      expect(result.current.list.activeKey).toBe('B');
    });

    it('保存が終わったらタブを閉じる', async () => {
      const { result, run } = setup([fresh('A')]);
      act(() => result.current.shell.tab.openTab());
      await act(async () => run());
      expect(result.current.shell.tab.open).toBe(false);
    });

    it('件数は下書きの数。sections / lookup は同じ入力なら同じ参照', () => {
      const { result, rerender } = setup([fresh('A'), fresh('B')]);
      const { sections, lookup } = result.current.shell.tab;
      expect(result.current.shell.tab.count).toBe(2);
      rerender();
      expect(result.current.shell.tab.sections).toBe(sections);
      expect(result.current.shell.tab.lookup).toBe(lookup);
    });
  });

  describe('validateForConfirm', () => {
    it('記事の検証で落ちたら false で、先頭の問題を setError に出す', () => {
      const { result, setError } = setup([fresh('A', { body: '' })]);
      let ok = true;
      act(() => {
        ok = result.current.shell.validateForConfirm();
      });
      expect(ok).toBe(false);
      expect(setError).toHaveBeenCalledWith('記事「A」: 本文を入力してください');
      expect(result.current.shell.confirmSummary).toBeNull();
    });

    it('通れば true で、要約は見出しだけを持ち本文を含まない', () => {
      const { result } = setup([fresh('A', { body: 'あ'.repeat(5000) })]);
      let ok = false;
      act(() => {
        ok = result.current.shell.validateForConfirm();
      });
      expect(ok).toBe(true);
      expect(result.current.shell.confirmSummary).toEqual({
        added: ['A'],
        updated: [],
        removed: [],
        mainBody: false
      });
      expect(JSON.stringify(result.current.shell.confirmSummary)).not.toContain('あ'.repeat(41));
    });
  });
});
