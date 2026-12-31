import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { ContentsViewFields } from './ContentsViewFields';
import {
  getContentsView,
  resetContentsViewStoreForTest,
  updateContentsView
} from '../../utils/contentsViewStore';
import type { ContentsViewSettings } from '../../types/contentsView';

// 表示形式の切替セグメントは統合ドロワー（ControlSections）側に移ったため、
// このコンポーネントの入力である contentsViewStore を直接動かして駆動する
const selectViewMode = (viewMode: ContentsViewSettings['viewMode']) =>
  act(() => updateContentsView({ viewMode }));

beforeEach(() => {
  localStorage.clear();
  resetContentsViewStoreForTest();
});

const renderFields = () => render(<ContentsViewFields />);

// 表示形式セグメントそのものの描画は ContentsControlDrawer 側で確認する
describe('ContentsViewFields: 表示形式ごとの出し分け', () => {
  it('リストを選ぶとサイズ設定（サイズの決め方・列数・実寸プレビュー）が消える', async () => {
    renderFields();
    selectViewMode('list');

    expect(getContentsView().viewMode).toBe('list');
    expect(screen.queryByRole('group', { name: 'PC の列数' })).not.toBeInTheDocument();
    expect(screen.queryByText('サイズの決め方')).not.toBeInTheDocument();
    expect(screen.queryByText(/カード幅 約/)).not.toBeInTheDocument();
  });

  it('コンパクトを選んでもサイズ設定は出ない', async () => {
    renderFields();
    selectViewMode('compact');

    expect(getContentsView().viewMode).toBe('compact');
    expect(screen.queryByText('サイズの決め方')).not.toBeInTheDocument();
  });

  it('リストからカードへ戻すとサイズ設定が再表示される', async () => {
    renderFields();
    selectViewMode('list');
    selectViewMode('card');

    expect(getContentsView().viewMode).toBe('card');
    expect(screen.getByRole('group', { name: 'PC の列数' })).toBeInTheDocument();
  });
});

describe('ContentsViewFields: モード切替', () => {
  it('列数モードでは現在ティアの列数を出し、幅の入力は出さない', () => {
    renderFields();
    expect(screen.getByRole('group', { name: 'PC の列数' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'カード1枚あたりの幅' })).not.toBeInTheDocument();
  });

  it('「幅で指定」に切り替えると列数の入力が消え幅の入力が出る', async () => {
    renderFields();
    await userEvent.click(screen.getByRole('radio', { name: /幅で指定/ }));

    expect(screen.queryByRole('group', { name: 'PC の列数' })).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'カード1枚あたりの幅' })).toBeInTheDocument();
    expect(getContentsView().mode).toBe('width');
  });
});

describe('ContentsViewFields: 値の変更がストアに届く', () => {
  it('列数の増減がストアへ反映される', async () => {
    renderFields();

    await userEvent.click(screen.getByRole('button', { name: 'PC の列数を増やす' }));
    expect(getContentsView().columns.pc).toBe(4);

    await userEvent.click(screen.getByRole('button', { name: 'PC の列数を減らす' }));
    expect(getContentsView().columns.pc).toBe(3);
  });

  it('幅の増減がストアへ反映される', async () => {
    renderFields();
    await userEvent.click(screen.getByRole('radio', { name: /幅で指定/ }));

    await userEvent.click(screen.getByRole('button', { name: 'カード1枚あたりの幅を増やす' }));
    expect(getContentsView().width.px).toBe(300);
  });
});

describe('ContentsViewFields: 実寸プレビュー', () => {
  // main-scroll-container の ResizeObserver は jsdom 未実装のため setup.ts で no-op モックされている
  // （コールバックを呼ばない）。ここだけ実測値を模した即時発火の ResizeObserver に差し替える
  class ImmediateResizeObserver {
    private callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
    }
    observe(target: Element) {
      this.callback(
        [{ contentRect: { width: 1040 } } as ResizeObserverEntry],
        this as unknown as ResizeObserver
      );
      void target;
    }
    unobserve() {}
    disconnect() {}
  }

  let originalResizeObserver: typeof ResizeObserver;
  let scrollContainer: HTMLDivElement;

  beforeEach(() => {
    originalResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = ImmediateResizeObserver as unknown as typeof ResizeObserver;
    scrollContainer = document.createElement('div');
    scrollContainer.id = 'main-scroll-container';
    document.body.appendChild(scrollContainer);
  });

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver;
    scrollContainer.remove();
  });

  it('現在の実効幅から算出したカード幅を表示する', () => {
    renderFields();
    // main-scroll-container の実測幅 1040px から card 用の固定パディング 40px を引いた
    // 実効幅 1000px / 3列 → (1000 - 2*16) / 3 = 322.67 → 約 323px
    expect(screen.getByText(/カード幅 約 323px/)).toBeInTheDocument();
  });
});

describe('ContentsViewFields: サムネイルの表示方法', () => {
  it('既定で「切り抜いて表示」が選択されている', () => {
    renderFields();
    expect(screen.getByRole('radio', { name: /切り抜いて表示/ })).toBeChecked();
  });

  it('「全体を表示」を選ぶと thumbnailFit=contain がストアに届く', async () => {
    renderFields();
    await userEvent.click(screen.getByRole('radio', { name: /全体を表示/ }));

    expect(getContentsView().thumbnailFit).toBe('contain');
  });

  it.each([['card'], ['tile'], ['list'], ['compact']] as const)(
    '%s でも切り抜く位置を選べて、選ぶとストアに届く',
    async (viewMode) => {
      renderFields();
      selectViewMode(viewMode);
      expect(screen.getByRole('radio', { name: /^中央/ })).toBeChecked();
      await userEvent.click(screen.getByRole('radio', { name: /^上/ }));

      expect(getContentsView().thumbnailPosition).toBe('top');
    }
  );

  it('「全体を表示」のときは、切り抜く位置を出さない', async () => {
    renderFields();
    await userEvent.click(screen.getByRole('radio', { name: /全体を表示/ }));

    expect(screen.queryByText('切り抜く位置')).not.toBeInTheDocument();
  });

  it.each([['list'], ['compact']] as const)(
    '%s 選択中でもサムネイルの表示方法は表示され続ける',
    (viewMode) => {
      renderFields();
      selectViewMode(viewMode);

      expect(screen.getByRole('radio', { name: /切り抜いて表示/ })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: /全体を表示/ })).toBeInTheDocument();
    }
  );
});

describe('ContentsViewFields: タイル表示のサイズ・見た目設定', () => {
  it('タイルを選ぶとタイル専用のサイズ設定・見た目設定が表示され、カードの列数UIは出ない', async () => {
    renderFields();
    selectViewMode('tile');

    expect(getContentsView().viewMode).toBe('tile');
    // タイルのサイズ設定（既定は列数モード・PC 6列）
    expect(screen.getByRole('group', { name: 'PC の列数' })).toBeInTheDocument();
    // タイル専用の見た目設定
    expect(screen.getByRole('radio', { name: 'なし' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'タイル間の余白' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /タイトルを表示/ })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /バッジを表示/ })).toBeInTheDocument();
  });

  it('タイルの列数を変えてもカードに戻すとカードの列数は変わらない（サイズ設定が独立している）', async () => {
    renderFields();
    selectViewMode('tile');
    await userEvent.click(screen.getByRole('button', { name: 'PC の列数を増やす' }));
    expect(getContentsView().tile.columns.pc).toBe(7);

    selectViewMode('card');
    expect(getContentsView().columns.pc).toBe(3);
  });

  it('角丸を変更するとストアの tile.radius に反映される', async () => {
    renderFields();
    selectViewMode('tile');
    await userEvent.click(screen.getByRole('radio', { name: '大' }));

    expect(getContentsView().tile.radius).toBe('lg');
  });

  it('カード選択中はタイル専用の見た目設定を表示しない', () => {
    renderFields();
    expect(screen.queryByRole('group', { name: 'タイル間の余白' })).not.toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: /バッジを表示/ })).not.toBeInTheDocument();
  });
});

describe('ContentsViewFields: 表示ティアの絞り込み', () => {
  // ドロワー専用になり、今見ているティアだけを編集対象にする（3ティア一括編集の /settings は廃止）
  it('今見ているティアの列数だけを表示する（他ティアは出さない）', () => {
    renderFields();

    expect(screen.getByRole('group', { name: 'PC の列数' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'スマホ の列数' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'タブレット の列数' })).not.toBeInTheDocument();
  });
});
