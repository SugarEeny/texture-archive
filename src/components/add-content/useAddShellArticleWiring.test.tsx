import { describe, it, expect, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import { createMockCollectedSlotFiles, createMockFileSlot } from '../../test-utils/mockFileSlot';
import type { CollectedDialogFileSet } from '../../utils/collected/collectedTypes';
import type { FileSlot } from '../../utils/fileUtils';
import type { AddContentShellProps } from './AddContentShellTypes';
import { useAddShellArticleWiring } from './useAddShellArticleWiring';

const wrapper = ({ children }: { children: ReactNode }) => (
  <ArticleDraftsProvider>{children}</ArticleDraftsProvider>
);

const SET: CollectedDialogFileSet = {
  collectedId: 4,
  setId: 1,
  kind: 'images',
  fileCount: 3,
  totalBytes: 1,
  status: 'ready'
};

function setup(
  fileSlots: FileSlot[],
  sets?: readonly CollectedDialogFileSet[],
  contentTypeId = ''
) {
  const form = {
    setError: vi.fn(),
    contentTypeId,
    setContentTypeId: vi.fn(),
    title: '',
    setTitle: vi.fn()
  } as unknown as AddContentShellProps['form'];
  const files = {
    fileSlots,
    selectedSlotId: 'main',
    setSelectedSlotId: vi.fn(),
    clearSlotFiles: vi.fn(),
    handleFileDrop: vi.fn()
  } as unknown as AddContentShellProps['files'];
  const page = { selectedSlot: fileSlots[0] } as AddContentShellProps['page'];
  return renderHook(
    () => ({
      wiring: useAddShellArticleWiring({ form, files, page, collectedFileSets: sets }),
      list: useArticleDraftsList()
    }),
    { wrapper }
  );
}

const view = (r: ReturnType<typeof setup>) =>
  (r.result.current.wiring.articlePanel as { props: { collectedView: unknown } } | undefined)?.props
    .collectedView;

describe('useAddShellArticleWiring - 採録の参照を描く値', () => {
  it('採録の束もスロットの束も無ければ渡さない（従来どおり）', () => {
    const r = setup([createMockFileSlot()]);
    act(() => r.result.current.wiring.tab.openTab());
    expect(view(r)).toBeNull();
  });

  it('束があれば sets と、スロットに載っているかの rows を渡す。外していれば checked: false', () => {
    const carried = setup(
      [
        createMockFileSlot({
          type: 'main',
          collectedFiles: createMockCollectedSlotFiles({ setId: 1, kind: 'images' })
        })
      ],
      [SET]
    );
    act(() => carried.result.current.wiring.tab.openTab());
    expect(view(carried)).toMatchObject({ sets: [SET], rows: [{ setId: 1, checked: true }] });

    const dropped = setup([createMockFileSlot()], [SET]);
    act(() => dropped.result.current.wiring.tab.openTab());
    expect(view(dropped)).toMatchObject({ rows: [{ setId: 1, checked: false }] });
  });

  it('打鍵では参照が変わらない（プレビューの Context が作り直されない）', () => {
    const slots = [createMockFileSlot()];
    const r = setup(slots, [SET]);
    act(() => r.result.current.wiring.tab.openTab());
    act(() => {
      const key = r.result.current.list.actions.add();
      r.result.current.list.actions.edit(key, { body: 'あ'.repeat(45) });
    });
    const before = view(r);
    act(() => {
      r.result.current.list.actions.edit(r.result.current.list.items[0].key, {
        body: 'あ'.repeat(46)
      });
    });
    expect(view(r)).toBe(before);
    r.rerender();
    expect(view(r)).toBe(before);
  });
});

describe('useAddShellArticleWiring - 本体が記事（案 B-a）', () => {
  it('本体が空で形式が未選択なら、左は入口・注記を出し、セグメントは出さない', () => {
    const r = setup([createMockFileSlot({ type: 'main' })]);
    const w = r.result.current.wiring;
    expect(w.fileArea).toBeDefined();
    expect(w.contentTypeHint).toBe(true);
    expect(w.topSlot).toBeUndefined();
    expect(w.articlePanel).toBeUndefined();
  });

  it('本体が記事なら、セグメントと `.md` の行（情報）を出し、挿入元にはしない', async () => {
    const r = setup([createMockFileSlot({ type: 'main' })], undefined, 'article');
    await waitFor(() => expect(r.result.current.list.items).toHaveLength(1));
    const w = r.result.current.wiring;
    expect(w.topSlot).toBeDefined();
    expect(w.contentTypeHint).toBe(false);
    expect(w.fileArea).toBeDefined();
    expect(w.articleTab.active).toBe(false);
    expect(w.sheetSections).toBeUndefined();
  });

  it('「本文」にすると、左は挿入元・右はエディタ（元 URL・公開日時なし）・SP のシートも挿入元になる', async () => {
    const r = setup([createMockFileSlot({ type: 'main' })], undefined, 'article');
    await waitFor(() => expect(r.result.current.list.items).toHaveLength(1));
    const topSlot = r.result.current.wiring.topSlot as { props: { onChange: (v: string) => void } };
    act(() => topSlot.props.onChange('body'));
    const w = r.result.current.wiring;
    expect(w.articleTab.active).toBe(true);
    expect(w.sheetSections).toEqual([]);
    expect(w.articlePanel).toBeDefined();
    expect(w.fileArea).toBeUndefined();
  });

  it('本体の下書きは子の記事の数に入らず、タブ行にも出ない', async () => {
    const r = setup([createMockFileSlot({ type: 'main' })], undefined, 'article');
    await waitFor(() => expect(r.result.current.list.items).toHaveLength(1));
    expect(r.result.current.wiring.tab.count).toBe(0);
    expect(r.result.current.wiring.tabs.map((t) => t.type)).toEqual(['main']);
  });

  it('確認を開く前の検証: 本体の本文が空なら false', async () => {
    const r = setup([createMockFileSlot({ type: 'main' })], undefined, 'article');
    await waitFor(() => expect(r.result.current.list.items).toHaveLength(1));
    let ok = true;
    act(() => {
      ok = r.result.current.wiring.validateForConfirm();
    });
    expect(ok).toBe(false);
  });
});
