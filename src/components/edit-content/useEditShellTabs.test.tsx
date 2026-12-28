import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import type { ExistingArticleSummary } from '../../contexts/ArticleDraftsProvider';
import { useEditShellTabList } from './useEditShellTabList';
import { useEditShellTabs } from './useEditShellTabs';

const summaries: ExistingArticleSummary[] = [{ articleId: 20, label: '紹介文', target: 'child' }];

const wrapper = ({ children }: { children: ReactNode }) => (
  <ArticleDraftsProvider initialSummaries={summaries}>{children}</ArticleDraftsProvider>
);

const main = { id: 'main', kind: 'existing-main', contentId: 1, label: null };
const variant = (id: number, over = {}) => ({
  id: `variant_${id}`,
  kind: 'existing-variant',
  contentId: id,
  label: null,
  markedForDeletion: false,
  ...over
});

function setup(over: Record<string, unknown> = {}, open = false) {
  const slots = {
    existingSlots: [main, variant(10), variant(30)],
    newVariantSlots: [] as { id: string; label?: string }[],
    newFilesPerSlot: {},
    deletedExistingFilesPerSlot: {},
    selectedSlotId: 'main',
    setSelectedSlotId: vi.fn(),
    isSlotLabelModified: vi.fn(() => false),
    updateExistingSlotLabel: vi.fn(),
    updateNewVariantLabel: vi.fn(),
    resetExistingSlotLabel: vi.fn(),
    addNewVariantSlot: vi.fn(),
    removeNewVariantSlot: vi.fn(),
    markForDeletion: vi.fn(),
    restoreVariant: vi.fn(),
    ...over
  };
  const tab = { open, openTab: vi.fn(), closeTab: vi.fn() };
  const typedSlots = slots as unknown as Parameters<typeof useEditShellTabs>[0]['slots'];
  const r = renderHook(
    () => ({
      shell: useEditShellTabs({
        slots: typedSlots,
        tab,
        tabs: useEditShellTabList({ slots: typedSlots })
      }),
      list: useArticleDraftsList()
    }),
    { wrapper }
  );
  return { r, slots, tab };
}

describe('useEditShellTabs', () => {
  it('本体 → 保存済みのバリアントと記事の子を id 昇順 → 新規 の順にタブにする', () => {
    const { r } = setup({ newVariantSlots: [{ id: 'new-variant-1' }] });
    const keys = r.result.current.shell.tabs.map((t) => t.key);
    expect(keys[0]).toBe('slot:main');
    expect(keys[1]).toBe('slot:variant_10');
    expect(keys[2]).toMatch(/^article:/);
    expect(keys.slice(3)).toEqual(['slot:variant_30', 'slot:new-variant-1']);
    expect(r.result.current.shell.tabs.map((t) => t.label)).toEqual([
      'main',
      'variant1',
      '紹介文',
      'variant3',
      'variant4'
    ]);
  });

  it('本体の記事の下書き(articleId が作品自身)はタブにしない', () => {
    const { r } = setup({}, false);
    act(() => {
      r.result.current.list.actions.restore({
        drafts: [
          {
            key: 'm',
            target: 'main',
            articleId: 1,
            origin: 'manual',
            collectedId: null,
            form: null,
            initial: null,
            summary: { label: '本体' },
            removed: false
          }
        ],
        activeKey: null
      } as never);
    });
    expect(r.result.current.shell.tabs.some((t) => t.key === 'article:m')).toBe(false);
  });

  it('selectedKey: 記事タブが閉じていればスロット、開いていれば記事', () => {
    expect(setup({ selectedSlotId: 'variant_10' }).r.result.current.shell.selectedKey).toBe(
      'slot:variant_10'
    );
    const opened = setup({}, true);
    act(() => {
      opened.r.result.current.list.actions.select(opened.r.result.current.list.items[0].key);
    });
    expect(opened.r.result.current.shell.selectedKey).toBe(
      `article:${opened.r.result.current.list.items[0].key}`
    );
  });

  it('選択: スロットは記事タブを閉じて選択、記事は openTab(key)', () => {
    const { r, slots, tab } = setup();
    r.result.current.shell.handlers.onSelect('slot:variant_10');
    expect(slots.setSelectedSlotId).toHaveBeenCalledWith('variant_10');
    expect(tab.closeTab).toHaveBeenCalled();
    r.result.current.shell.handlers.onSelect('article:abc');
    expect(tab.openTab).toHaveBeenCalledWith('abc');
  });

  it('ラベル: 保存済みは updateExistingSlotLabel、新規は updateNewVariantLabel、記事は title', () => {
    const { r, slots } = setup({ newVariantSlots: [{ id: 'n1' }] });
    r.result.current.shell.handlers.onLabelChange('slot:variant_10', '特典');
    expect(slots.updateExistingSlotLabel).toHaveBeenCalledWith('variant_10', '特典');
    r.result.current.shell.handlers.onLabelChange('slot:n1', '新');
    expect(slots.updateNewVariantLabel).toHaveBeenCalledWith('n1', '新');
    r.result.current.shell.handlers.onLabelChange('slot:main', '本');
    expect(slots.updateExistingSlotLabel).toHaveBeenCalledWith('main', '本');
  });

  it('modified と リセット: 保存済みのラベル変更は警告 + resetExistingSlotLabel', () => {
    const { r, slots } = setup({ isSlotLabelModified: vi.fn((id: string) => id === 'variant_10') });
    const t = r.result.current.shell.tabs.find((x) => x.key === 'slot:variant_10');
    expect(t).toMatchObject({ modified: true, unsaved: false });
    r.result.current.shell.handlers.onLabelReset('slot:variant_10');
    expect(slots.resetExistingSlotLabel).toHaveBeenCalledWith('variant_10');
  });

  it('本文を読み込む前の既存の記事は、ラベルを編集できない', () => {
    const { r } = setup();
    const article = r.result.current.shell.tabs.find((t) => t.type === 'article');
    expect(article?.labelEditable).toBe(false);
  });

  it('×: 保存済みは削除予約(選択中なら本体へ戻す)、新規は除去、本体は何もしない', () => {
    const { r, slots } = setup({ selectedSlotId: 'variant_10', newVariantSlots: [{ id: 'n1' }] });
    r.result.current.shell.handlers.onRemove('slot:variant_10');
    expect(slots.markForDeletion).toHaveBeenCalledWith(10);
    expect(slots.setSelectedSlotId).toHaveBeenCalledWith('main');
    r.result.current.shell.handlers.onRemove('slot:n1');
    expect(slots.removeNewVariantSlot).toHaveBeenCalledWith('n1');
    slots.markForDeletion.mockClear();
    r.result.current.shell.handlers.onRemove('slot:main');
    expect(slots.markForDeletion).not.toHaveBeenCalled();
  });

  it('×: 保存済みの記事は予約になりタブに残り、取り消しで戻る', () => {
    const { r } = setup();
    const key = r.result.current.list.items[0].key;
    act(() => r.result.current.shell.handlers.onRemove(`article:${key}`));
    const pending = r.result.current.shell.tabs.find((t) => t.key === `article:${key}`);
    expect(pending?.pendingRemoval).toBe(true);
    expect(pending?.label).toBe('紹介文');
    act(() => r.result.current.shell.handlers.onRestore(`article:${key}`));
    expect(
      r.result.current.shell.tabs.find((t) => t.key === `article:${key}`)?.pendingRemoval
    ).toBe(false);
  });

  it('×: 新規の記事はタブごと消える', () => {
    const { r } = setup();
    act(() => r.result.current.shell.handlers.onAddArticle());
    const newKey = r.result.current.list.items.at(-1)!.key;
    act(() => r.result.current.shell.handlers.onRemove(`article:${newKey}`));
    expect(r.result.current.shell.tabs.some((t) => t.key === `article:${newKey}`)).toBe(false);
  });

  it('削除を取り消す: 保存済みのバリアントは restoreVariant(contentId)', () => {
    const { r, slots } = setup({
      existingSlots: [main, variant(10, { markedForDeletion: true }), variant(30)]
    });
    expect(
      r.result.current.shell.tabs.find((t) => t.key === 'slot:variant_10')?.pendingRemoval
    ).toBe(true);
    r.result.current.shell.handlers.onRestore('slot:variant_10');
    expect(slots.restoreVariant).toHaveBeenCalledWith(10);
  });

  it('削除予約でも番号(variantN)は変わらない', () => {
    const marked = setup({
      existingSlots: [main, variant(10, { markedForDeletion: true }), variant(30)]
    });
    const normal = setup();
    expect(marked.r.result.current.shell.tabs.map((t) => t.label)).toEqual(
      normal.r.result.current.shell.tabs.map((t) => t.label)
    );
  });

  it('+ の 2 項目: 差分は addNewVariantSlot して閉じる、記事は下書きを足して openTab', () => {
    const { r, slots, tab } = setup();
    r.result.current.shell.handlers.onAddVariant();
    expect(slots.addNewVariantSlot).toHaveBeenCalledTimes(1);
    expect(tab.closeTab).toHaveBeenCalled();
    act(() => r.result.current.shell.handlers.onAddArticle());
    const added = r.result.current.list.items.at(-1)!.key;
    expect(tab.openTab).toHaveBeenCalledWith(added);
  });
});
