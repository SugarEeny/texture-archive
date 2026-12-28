import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import { createMockFileSlot } from '../../test-utils/mockFileSlot';
import type { FileSlot } from '../../utils/fileUtils';
import { useAddShellTabList } from './useAddShellTabList';
import { useAddShellTabs } from './useAddShellTabs';

const wrapper = ({ children }: { children: ReactNode }) => (
  <ArticleDraftsProvider>{children}</ArticleDraftsProvider>
);

function setup(fileSlots: FileSlot[], selectedSlotId = 'main', open = false) {
  const files = {
    fileSlots,
    selectedSlotId,
    setSelectedSlotId: vi.fn(),
    updateSlot: vi.fn(),
    addVariantSlot: vi.fn(),
    removeSlot: vi.fn()
  };
  const tab = { open, openTab: vi.fn(), closeTab: vi.fn() };
  const r = renderHook(
    () => ({
      shell: useAddShellTabs({ files, tab, tabs: useAddShellTabList(fileSlots) }),
      list: useArticleDraftsList()
    }),
    { wrapper }
  );
  return { r, files, tab };
}

const slots = () => [
  createMockFileSlot({ id: 'main', type: 'main', label: '' }),
  createMockFileSlot({ id: 'v1', type: 'variant', label: '' })
];

describe('useAddShellTabs', () => {
  it('スロットと記事の下書きをタブにする', () => {
    const { r } = setup(slots());
    act(() => {
      r.result.current.list.actions.add('child');
    });
    const keys = r.result.current.shell.tabs.map((t) => t.key);
    expect(keys.slice(0, 2)).toEqual(['slot:main', 'slot:v1']);
    expect(keys[2]).toMatch(/^article:/);
  });

  it('selectedKey: 記事タブが閉じていればスロット、開いていれば記事', () => {
    const closed = setup(slots(), 'v1');
    expect(closed.r.result.current.shell.selectedKey).toBe('slot:v1');
    const opened = setup(slots(), 'v1', true);
    let key = '';
    act(() => {
      key = opened.r.result.current.list.actions.add('child');
    });
    expect(opened.r.result.current.shell.selectedKey).toBe(`article:${key}`);
  });

  it('スロットのタブを選ぶと記事タブを閉じてスロットを選ぶ', () => {
    const { r, files, tab } = setup(slots());
    r.result.current.shell.handlers.onSelect('slot:v1');
    expect(files.setSelectedSlotId).toHaveBeenCalledWith('v1');
    expect(tab.closeTab).toHaveBeenCalled();
  });

  it('記事のタブを選ぶと openTab(key)', () => {
    const { r, tab } = setup(slots());
    r.result.current.shell.handlers.onSelect('article:abc');
    expect(tab.openTab).toHaveBeenCalledWith('abc');
  });

  it('ラベル: スロットは updateSlot、記事は下書きの title', () => {
    const { r, files } = setup(slots());
    r.result.current.shell.handlers.onLabelChange('slot:v1', '特典');
    expect(files.updateSlot).toHaveBeenCalledWith('v1', { label: '特典' });
    let key = '';
    act(() => {
      key = r.result.current.list.actions.add('child');
    });
    act(() => r.result.current.shell.handlers.onLabelChange(`article:${key}`, '題'));
    expect(r.result.current.list.items.find((i) => i.key === key)?.heading).toBe('題');
  });

  it('×: スロットは removeSlot、記事は下書きを消す', () => {
    const { r, files } = setup(slots());
    r.result.current.shell.handlers.onRemove('slot:v1');
    expect(files.removeSlot).toHaveBeenCalledWith('v1');
    let key = '';
    act(() => {
      key = r.result.current.list.actions.add('child');
    });
    act(() => r.result.current.shell.handlers.onRemove(`article:${key}`));
    expect(r.result.current.list.items).toHaveLength(0);
  });

  it('+ の「差分を追加」: addVariantSlot して記事タブを閉じる', () => {
    const { r, files, tab } = setup(slots());
    r.result.current.shell.handlers.onAddVariant();
    expect(files.addVariantSlot).toHaveBeenCalledTimes(1);
    expect(tab.closeTab).toHaveBeenCalled();
  });

  it('+ の「記事を追加」: 下書きを足してその key で openTab', () => {
    const { r, tab } = setup(slots());
    act(() => r.result.current.shell.handlers.onAddArticle());
    const added = r.result.current.list.items[0].key;
    expect(tab.openTab).toHaveBeenCalledWith(added);
  });

  it('タイトルが空の記事のタブは「無題の記事」でなく variantN になる(スロットの続き番号)', () => {
    const { r } = setup(slots());
    let key = '';
    act(() => {
      key = r.result.current.list.actions.add('child');
    });
    const tab = r.result.current.shell.tabs.find((t) => t.key === `article:${key}`);
    expect(tab?.label).toBe('variant2');
    act(() => r.result.current.shell.handlers.onLabelChange(`article:${key}`, '題'));
    expect(r.result.current.shell.tabs.find((t) => t.key === `article:${key}`)?.label).toBe('題');
  });
});
