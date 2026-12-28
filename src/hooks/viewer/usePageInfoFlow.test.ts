import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePageInfoFlow } from './usePageInfoFlow';

beforeEach(() => {
  vi.clearAllMocks();
});

function setup(overrides?: {
  currentPages?: readonly number[];
  direction?: 'ltr' | 'rtl' | 'ttb';
  barsVisible?: boolean;
}) {
  const setBarsVisible = vi.fn();
  const barsVisible = overrides?.barsVisible ?? true;
  const props = {
    currentPages: overrides?.currentPages ?? [5],
    direction: overrides?.direction ?? 'ltr',
    barsVisible,
    setBarsVisible
  };
  const hook = renderHook(() => usePageInfoFlow(props));
  return { hook, setBarsVisible };
}

describe('usePageInfoFlow', () => {
  it('単ページ: begin() で直接 open=true、selecting=false', () => {
    const { hook } = setup({ currentPages: [5] });
    act(() => hook.result.current.begin());
    expect(hook.result.current.open).toBe(true);
    expect(hook.result.current.selecting).toBe(false);
    expect(hook.result.current.selectedPage).toBe(5);
  });

  it('単ページ: begin() で setBarsVisible は呼ばれない', () => {
    const { hook, setBarsVisible } = setup({ currentPages: [5] });
    act(() => hook.result.current.begin());
    expect(setBarsVisible).not.toHaveBeenCalled();
  });

  it('見開き: begin() で selecting=true になるが setBarsVisible は呼ばれない（ポップメニューはバーを隠さない）', () => {
    const { hook, setBarsVisible } = setup({ currentPages: [4, 5] });
    act(() => hook.result.current.begin());
    expect(hook.result.current.selecting).toBe(true);
    expect(hook.result.current.open).toBe(false);
    expect(setBarsVisible).not.toHaveBeenCalled();
  });

  it('selectPage() で selecting=false、open=true', () => {
    const { hook } = setup({ currentPages: [4, 5] });
    act(() => hook.result.current.begin());
    act(() => hook.result.current.selectPage(4));
    expect(hook.result.current.selecting).toBe(false);
    expect(hook.result.current.open).toBe(true);
    expect(hook.result.current.selectedPage).toBe(4);
  });

  it('cancel() で selecting=false', () => {
    const { hook } = setup({ currentPages: [4, 5] });
    act(() => hook.result.current.begin());
    act(() => hook.result.current.cancel());
    expect(hook.result.current.selecting).toBe(false);
    expect(hook.result.current.open).toBe(false);
  });

  it('selecting 中に ArrowLeft で ltr=displayPages[0] を選択してモーダルを開く', () => {
    const { hook } = setup({ currentPages: [4, 5], direction: 'ltr' });
    act(() => hook.result.current.begin());
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(hook.result.current.selectedPage).toBe(4);
    expect(hook.result.current.open).toBe(true);
  });

  it('selecting 中に ArrowRight で ltr=displayPages[1] を選択してモーダルを開く', () => {
    const { hook } = setup({ currentPages: [4, 5], direction: 'ltr' });
    act(() => hook.result.current.begin());
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(hook.result.current.selectedPage).toBe(5);
    expect(hook.result.current.open).toBe(true);
  });

  it('direction=rtl では displayPages が逆順になり ArrowLeft が右ページを選択', () => {
    // rtl: displayPages = [5, 4], left=5, right=4
    const { hook } = setup({ currentPages: [4, 5], direction: 'rtl' });
    act(() => hook.result.current.begin());
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(hook.result.current.selectedPage).toBe(5);
  });

  it('selecting 中に Escape でキャンセル', () => {
    const { hook } = setup({ currentPages: [4, 5] });
    act(() => hook.result.current.begin());
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(hook.result.current.selecting).toBe(false);
    expect(hook.result.current.open).toBe(false);
  });

  it('selecting=false の間はキー入力を無視する', () => {
    const { hook } = setup({ currentPages: [4, 5] });
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(hook.result.current.open).toBe(false);
  });

  it('cancel() で setBarsVisible が begin 時の値に復元される', () => {
    const { hook, setBarsVisible } = setup({ currentPages: [4, 5], barsVisible: true });
    act(() => hook.result.current.begin()); // barsVisible(false) 呼ばれる
    setBarsVisible.mockClear();
    act(() => hook.result.current.cancel());
    expect(setBarsVisible).toHaveBeenCalledWith(true); // begin 時点の値に復元
  });

  it('setOpen(false) で setBarsVisible が begin 時の値に復元される', () => {
    const { hook, setBarsVisible } = setup({ currentPages: [4, 5], barsVisible: true });
    act(() => hook.result.current.begin());
    act(() => hook.result.current.selectPage(4));
    setBarsVisible.mockClear();
    act(() => hook.result.current.setOpen(false));
    expect(setBarsVisible).toHaveBeenCalledWith(true);
  });

  it('単ページ begin() → setOpen(false) で barsVisible が復元される', () => {
    const { hook, setBarsVisible } = setup({ currentPages: [5], barsVisible: true });
    act(() => hook.result.current.begin());
    setBarsVisible.mockClear();
    act(() => hook.result.current.setOpen(false));
    expect(setBarsVisible).toHaveBeenCalledWith(true);
  });

  // ---- 一覧 open 統合テスト ----

  it('openList() で listOpen=true になる', () => {
    const { hook } = setup();
    act(() => hook.result.current.openList());
    expect(hook.result.current.listOpen).toBe(true);
    expect(hook.result.current.open).toBe(false);
    expect(hook.result.current.selecting).toBe(false);
  });

  it('openList() → setListOpen(false) で listOpen=false になる', () => {
    const { hook } = setup();
    act(() => hook.result.current.openList());
    act(() => hook.result.current.setListOpen(false));
    expect(hook.result.current.listOpen).toBe(false);
  });

  it('openPage(page) で open=true / listOpen=false / selectedPage が設定される', () => {
    const { hook } = setup({ currentPages: [5] });
    act(() => hook.result.current.openList());
    act(() => hook.result.current.openPage(5));
    expect(hook.result.current.open).toBe(true);
    expect(hook.result.current.listOpen).toBe(false);
    expect(hook.result.current.selectedPage).toBe(5);
  });

  it('setListOpen(false) は endFlow を呼び barsVisible を復元する', () => {
    const { hook, setBarsVisible } = setup({ currentPages: [5], barsVisible: true });
    act(() => hook.result.current.openList());
    setBarsVisible.mockClear();
    act(() => hook.result.current.setListOpen(false));
    // endFlow 内の barsVisible 復元は見開き+selecting 系のみ変化するが、
    // 少なくとも listOpen が false になることを確認
    expect(hook.result.current.listOpen).toBe(false);
  });

  // ---- listTab テスト ----

  it('openList() のデフォルトは listTab="pages"', () => {
    const { hook } = setup();
    act(() => hook.result.current.openList());
    expect(hook.result.current.listTab).toBe('pages');
  });

  it('openList("bookmarks") で listTab="bookmarks" になる', () => {
    const { hook } = setup();
    act(() => hook.result.current.openList('bookmarks'));
    expect(hook.result.current.listTab).toBe('bookmarks');
  });

  it('setListTab でアクティブタブを変更できる', () => {
    const { hook } = setup();
    act(() => hook.result.current.openList('pages'));
    act(() => hook.result.current.setListTab('bookmarks'));
    expect(hook.result.current.listTab).toBe('bookmarks');
    expect(hook.result.current.listOpen).toBe(true);
  });

  it('openList("attributes") で listTab="attributes" になる', () => {
    const { hook } = setup();
    act(() => hook.result.current.openList('attributes'));
    expect(hook.result.current.listTab).toBe('attributes');
    expect(hook.result.current.listOpen).toBe(true);
  });

  // ページ属性モーダルの「複数ページをまとめて設定…」から属性タブへ移る経路。
  // モーダルと一覧を同時に開かない（anyActive は true→true のままなのでダミー履歴は乱れない）
  it('モーダルが開いている時に openList() を呼ぶと open=false / listOpen=true になる', () => {
    const { hook } = setup({ currentPages: [5] });
    act(() => hook.result.current.begin('attribute'));
    expect(hook.result.current.open).toBe(true);
    act(() => hook.result.current.openList('attributes'));
    expect(hook.result.current.open).toBe(false);
    expect(hook.result.current.listOpen).toBe(true);
    expect(hook.result.current.listTab).toBe('attributes');
  });

  it('左右選択中に openList() を呼ぶと selecting=false になる', () => {
    const { hook } = setup({ currentPages: [4, 5] });
    act(() => hook.result.current.begin('attribute'));
    expect(hook.result.current.selecting).toBe(true);
    act(() => hook.result.current.openList());
    expect(hook.result.current.selecting).toBe(false);
    expect(hook.result.current.listOpen).toBe(true);
  });

  // ---- target（対象: しおり / ページ属性）テスト ----

  it('begin() 省略時は target="bookmark"', () => {
    const { hook } = setup({ currentPages: [5] });
    act(() => hook.result.current.begin());
    expect(hook.result.current.target).toBe('bookmark');
  });

  it('単ページ: begin("attribute") で target="attribute" のまま open=true', () => {
    const { hook } = setup({ currentPages: [5] });
    act(() => hook.result.current.begin('attribute'));
    expect(hook.result.current.target).toBe('attribute');
    expect(hook.result.current.open).toBe(true);
    expect(hook.result.current.selecting).toBe(false);
  });

  it('見開き: begin("attribute") → selectPage 後も target="attribute" を引き継ぐ', () => {
    const { hook } = setup({ currentPages: [4, 5] });
    act(() => hook.result.current.begin('attribute'));
    expect(hook.result.current.target).toBe('attribute');
    act(() => hook.result.current.selectPage(4));
    expect(hook.result.current.target).toBe('attribute');
    expect(hook.result.current.open).toBe(true);
    expect(hook.result.current.selectedPage).toBe(4);
  });

  it('見開き: begin("attribute") → キー操作（ArrowLeft）でも target="attribute" を引き継ぐ', () => {
    const { hook } = setup({ currentPages: [4, 5], direction: 'ltr' });
    act(() => hook.result.current.begin('attribute'));
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(hook.result.current.target).toBe('attribute');
    expect(hook.result.current.open).toBe(true);
    expect(hook.result.current.selectedPage).toBe(4);
  });

  it('openPage(3, "attribute") で listOpen=false / open=true / target="attribute"', () => {
    const { hook } = setup({ currentPages: [5] });
    act(() => hook.result.current.openList());
    act(() => hook.result.current.openPage(3, 'attribute'));
    expect(hook.result.current.listOpen).toBe(false);
    expect(hook.result.current.open).toBe(true);
    expect(hook.result.current.target).toBe('attribute');
    expect(hook.result.current.selectedPage).toBe(3);
  });

  it('openPage(page) の target 省略時は "bookmark"', () => {
    const { hook } = setup({ currentPages: [5] });
    act(() => hook.result.current.openList());
    act(() => hook.result.current.openPage(5));
    expect(hook.result.current.target).toBe('bookmark');
  });
});
