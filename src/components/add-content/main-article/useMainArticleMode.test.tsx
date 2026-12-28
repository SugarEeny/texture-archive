import { describe, it, expect, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { ArticleDraftsProvider } from '../../../contexts/ArticleDraftsProvider';
import {
  useArticleDraftEditor,
  useArticleDraftsList
} from '../../../contexts/ArticleDraftsContext';
import { createMockFileSlot } from '../../../test-utils/mockFileSlot';
import type { FileSlot } from '../../../utils/fileUtils';
import { useMainArticleMode } from './useMainArticleMode';

const wrapper = ({ children }: { children: ReactNode }) => (
  <ArticleDraftsProvider>{children}</ArticleDraftsProvider>
);

const mdFile = (body: string, name = 'note.md') => new File([body], name);

function setup(opts: { slots?: FileSlot[]; contentTypeId?: string; title?: string } = {}) {
  const slots = opts.slots ?? [createMockFileSlot({ id: 'main', type: 'main' })];
  const spies = {
    setError: vi.fn(),
    handleFileDrop: vi.fn(),
    setSelectedSlotId: vi.fn(),
    closeTab: vi.fn(),
    setTitle: vi.fn()
  };
  const r = renderHook(
    () => {
      const [contentTypeId, setContentTypeId] = useState(opts.contentTypeId ?? '');
      const mode = useMainArticleMode({
        contentTypeId,
        setContentTypeId,
        title: opts.title ?? '',
        fileSlots: slots,
        onMainTab: true,
        ...spies
      });
      return {
        mode,
        contentTypeId,
        setContentTypeId,
        list: useArticleDraftsList(),
        editor: useArticleDraftEditor()
      };
    },
    { wrapper }
  );
  return { r, spies };
}

const mainDraft = (r: ReturnType<typeof setup>['r']) =>
  r.result.current.list.items.find((i) => i.target === 'main');

describe('useMainArticleMode - 経路 3 作品形式を手で記事にする（ファイルがある本体では「記事」は候補に出ない）', () => {
  it('作品形式を手で記事にすると、、空の本体の下書きができて「本文」が開く', async () => {
    const { r } = setup();
    expect(r.result.current.mode.showEntry).toBe(true);
    expect(r.result.current.mode.hint).toBe(true);
    act(() => r.result.current.setContentTypeId('article'));
    expect(r.result.current.contentTypeId).toBe('article');
    await waitFor(() => expect(mainDraft(r)).toBeDefined());
    expect(r.result.current.mode.view).toBe('body');
    expect(r.result.current.mode.bodyReady).toBe(true);
    expect(r.result.current.mode.showEntry).toBe(false);
    expect(r.result.current.mode.hint).toBe(false);
  });

  it('記事でなくなったら、本体の下書きは保存されない状態になる（本文が空に戻る）', async () => {
    const { r } = setup({ contentTypeId: 'article' });
    await waitFor(() => expect(mainDraft(r)).toBeDefined());
    act(() => r.result.current.editor.setField('body', '本文'));
    await waitFor(() => expect(mainDraft(r)?.dirty).toBe(true));
    act(() => r.result.current.setContentTypeId('manga'));
    await waitFor(() => expect(mainDraft(r)?.dirty).toBe(false));
    expect(r.result.current.mode.active).toBe(false);
  });
});

describe('useMainArticleMode - 経路 2 .md のドロップ', () => {
  it('.md を本文へ読み込み、作品形式を記事にして「本文」を開く。アップロード（スロットへの追加）はしない', async () => {
    const { r, spies } = setup();
    await act(async () => r.result.current.mode.onFiles([mdFile('# 題名\n本文です')]));
    await waitFor(() => expect(r.result.current.contentTypeId).toBe('article'));
    expect(spies.handleFileDrop).not.toHaveBeenCalled();
    expect(r.result.current.mode.view).toBe('body');
    await waitFor(() => expect(r.result.current.editor.form?.body).toBe('# 題名\n本文です'));
    expect(mainDraft(r)?.dirty).toBe(true);
  });

  it('作品名が空なら先頭の見出しを入れ、空でなければ変えない', async () => {
    const empty = setup();
    await act(async () => empty.r.result.current.mode.onFiles([mdFile('# 見出し\n本文')]));
    await waitFor(() => expect(empty.spies.setTitle).toHaveBeenCalledWith('見出し'));
    const filled = setup({ title: '既存の作品名' });
    await act(async () => filled.r.result.current.mode.onFiles([mdFile('# 見出し\n本文')]));
    await waitFor(() => expect(filled.r.result.current.contentTypeId).toBe('article'));
    expect(filled.spies.setTitle).not.toHaveBeenCalled();
  });

  it('上限を超える .md はエラーにして何も変えない', async () => {
    const { r, spies } = setup();
    await act(async () => r.result.current.mode.onFiles([mdFile('a'.repeat(200_001))]));
    await waitFor(() => expect(spies.setError).toHaveBeenCalled());
    expect(r.result.current.contentTypeId).toBe('');
    expect(mainDraft(r)).toBeUndefined();
  });

  it('.md 以外・複数件・本体にファイルがあるときは今までどおりスロットへ渡す', async () => {
    const { r, spies } = setup();
    const zip = new File(['z'], 'a.zip');
    act(() => r.result.current.mode.onFiles([zip]));
    act(() => r.result.current.mode.onFiles([mdFile('a'), mdFile('b', 'b.md')]));
    expect(spies.handleFileDrop).toHaveBeenCalledTimes(2);
    expect(spies.handleFileDrop).toHaveBeenCalledWith('main', [zip]);

    const slot = createMockFileSlot({ id: 'main', type: 'main', files: [zip] });
    const withFile = setup({ slots: [slot] });
    act(() => withFile.r.result.current.mode.onFiles([mdFile('a')]));
    expect(withFile.spies.handleFileDrop).toHaveBeenCalledTimes(1);
  });
});

describe('useMainArticleMode - 検証', () => {
  it('本体が記事で本文が空なら false。本体へ移って「本文」を開き、理由を出す', async () => {
    const { r, spies } = setup({ contentTypeId: 'article' });
    await waitFor(() => expect(mainDraft(r)).toBeDefined());
    act(() => r.result.current.mode.setView('info'));
    let ok = true;
    act(() => {
      ok = r.result.current.mode.validate();
    });
    expect(ok).toBe(false);
    expect(r.result.current.mode.view).toBe('body');
    expect(r.result.current.mode.showIssue).toBe(true);
    expect(spies.setSelectedSlotId).toHaveBeenCalledWith('main');
    expect(spies.closeTab).toHaveBeenCalled();
  });

  it('本文があれば true、記事でなければ常に true', async () => {
    const { r } = setup({ contentTypeId: 'article' });
    await waitFor(() => expect(r.result.current.editor.draftKey).not.toBeNull());
    act(() => r.result.current.editor.setField('body', '本文'));
    expect(r.result.current.mode.validate()).toBe(true);
    expect(setup().r.result.current.mode.validate()).toBe(true);
  });

  it('本文が上限を超えていても false', async () => {
    const { r } = setup({ contentTypeId: 'article' });
    await waitFor(() => expect(r.result.current.editor.draftKey).not.toBeNull());
    act(() => r.result.current.editor.setField('body', 'a'.repeat(200_001)));
    expect(r.result.current.mode.validate()).toBe(false);
  });
});
