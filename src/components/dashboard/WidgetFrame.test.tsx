import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_BOX_STYLE } from '@/types/dashboard';
import type { DashboardGroup } from '@/types/dashboard';
import { WidgetFrame } from './WidgetFrame';
import {
  DashboardGroupBox,
  DASHBOARD_WIDGET_SELECTOR,
  DASHBOARD_PASSTHROUGH_SELECTOR
} from './DashboardGroupBox';

/** children を包むラッパ（pointer-events の可否はここに当たる） */
function contentWrapperOf(child: HTMLElement): HTMLElement {
  return child.parentElement as HTMLElement;
}

describe('WidgetFrame 見出し', () => {
  it('title を渡すと見出し行が出る', () => {
    render(
      <WidgetFrame box={DEFAULT_BOX_STYLE} title='お気に入り'>
        <span>中身</span>
      </WidgetFrame>
    );
    expect(screen.getByText('お気に入り')).toBeInTheDocument();
  });

  it('title 省略時は見出し行を描かない（透明な単体ウィジェット用）', () => {
    const { container } = render(
      <WidgetFrame box={DEFAULT_BOX_STYLE}>
        <span>中身</span>
      </WidgetFrame>
    );
    expect(container.textContent).toBe('中身');
  });

  it('children は常に描画される', () => {
    render(
      <WidgetFrame box={DEFAULT_BOX_STYLE} title='見出し'>
        <span>中身</span>
      </WidgetFrame>
    );
    expect(screen.getByText('中身')).toBeInTheDocument();
  });

  it('box の解決結果が外側に当たる', () => {
    const { container } = render(
      <WidgetFrame box={{ ...DEFAULT_BOX_STYLE, surface: 'card', border: 'thin' }}>
        <span>中身</span>
      </WidgetFrame>
    );
    const frame = container.firstElementChild as HTMLElement;
    expect(frame).toHaveClass('bg-card');
    expect(frame.style.borderTopWidth).toBe('1px');
  });
});

// 選択はキャンバスが一手に引き受ける（重なった要素をクリックで巡回させるため、
// 個々の箱が自分で選択すると上に乗っているものがクリックを奪ってしまう）。
// WidgetFrame は見た目と「中身へ操作を通すか」だけを担う
describe('WidgetFrame は選択を自分で決めない', () => {
  it('編集中もクリックを自前で処理しない（キャンバスがキャプチャして決める）', async () => {
    const onParentClick = vi.fn();
    render(
      <div onClick={onParentClick}>
        <WidgetFrame box={DEFAULT_BOX_STYLE} isEditing>
          <span>中身</span>
        </WidgetFrame>
      </div>
    );
    await userEvent.click(screen.getByText('中身'));
    // 自分で握り潰さないので親までは届く（実際のキャンバスはキャプチャ段階で止める）
    expect(onParentClick).toHaveBeenCalled();
  });
});

describe('WidgetFrame 編集中の中身の操作', () => {
  it('編集中は中身がクリックを受けない（作品を押して詳細へ飛ぶのを止める）', () => {
    render(
      <WidgetFrame box={DEFAULT_BOX_STYLE} isEditing>
        <span>中身</span>
      </WidgetFrame>
    );
    expect(contentWrapperOf(screen.getByText('中身'))).toHaveClass('pointer-events-none');
  });

  it('閲覧中は中身のクリックを通す', () => {
    render(
      <WidgetFrame box={DEFAULT_BOX_STYLE}>
        <span>中身</span>
      </WidgetFrame>
    );
    expect(contentWrapperOf(screen.getByText('中身'))).not.toHaveClass('pointer-events-none');
  });

  it('グループは編集中も中身を通す（内側グリッドのドラッグと選択を殺さないため）', () => {
    render(
      <WidgetFrame box={DEFAULT_BOX_STYLE} isEditing kind='group'>
        <span>中身</span>
      </WidgetFrame>
    );
    expect(contentWrapperOf(screen.getByText('中身'))).not.toHaveClass('pointer-events-none');
  });
});

describe('WidgetFrame 掴む場所', () => {
  it('編集モード中は箱全体が掴める見た目になる', () => {
    const { container } = render(
      <WidgetFrame box={DEFAULT_BOX_STYLE} isEditing>
        <span>中身</span>
      </WidgetFrame>
    );
    const frame = container.firstElementChild as HTMLElement;
    expect(frame).toHaveClass('cursor-grab');
    expect(frame.className).toContain('active:cursor-grabbing');
    // touch-none が無いと、掴んだ指の動きをブラウザのスクロールに取られる
    expect(frame).toHaveClass('touch-none');
  });

  it('閲覧モードでは掴める見た目を出さない（動かせないのに掴めると誤解させないため）', () => {
    const { container } = render(
      <WidgetFrame box={DEFAULT_BOX_STYLE}>
        <span>中身</span>
      </WidgetFrame>
    );
    const frame = container.firstElementChild as HTMLElement;
    expect(frame).not.toHaveClass('cursor-grab');
    expect(frame).not.toHaveClass('touch-none');
  });

  it('編集モード中もつまみアイコンは描かない（箱のどこでも掴めるので不要）', () => {
    const { container } = render(
      <WidgetFrame box={DEFAULT_BOX_STYLE} isEditing>
        <span>中身</span>
      </WidgetFrame>
    );
    expect(container.querySelector('svg')).toBeNull();
  });

  it('見出しは編集モード中も残る（グループを掴む目印になる）', () => {
    render(
      <WidgetFrame box={DEFAULT_BOX_STYLE} isEditing title='お気に入り'>
        <span>中身</span>
      </WidgetFrame>
    );
    expect(screen.getByText('お気に入り')).toBeInTheDocument();
  });
});

/**
 * 入れ子グリッドで「どちらが動くか」を分ける目印のテスト。
 * 目印を**付ける**のは DashboardGroupBox だが、掴める場所の規約は WidgetFrame と表裏一体なので
 * ここに置く（DashboardGroupBox は単体のテストファイルを持たない）。
 */
describe('入れ子グリッドのドラッグ分離', () => {
  const GROUP: DashboardGroup = {
    id: 'g1',
    layout: { x: 0, y: 0, w: 6, h: 4 },
    title: 'グループ見出し',
    innerCols: 12,
    innerRows: 6,
    style: DEFAULT_BOX_STYLE,
    widgets: [
      {
        id: 'w1',
        type: 'text',
        layout: { x: 0, y: 0, w: 4, h: 2 },
        style: DEFAULT_BOX_STYLE,
        text: 'メモ',
        size: 'md',
        align: 'left',
        weight: 'normal'
      }
    ]
  };

  // jsdom は clientWidth が常に 0 で、幅が確定するまで内側グリッドが描かれない
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(600);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(400);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function renderGroup(selectedId: string | null = null, isEditing = true) {
    return render(
      <DashboardGroupBox
        group={GROUP}
        isEditing={isEditing}
        selectedId={selectedId}
        isActive={selectedId !== null}
        onGroupChange={vi.fn()}
        allowOverlap={false}
      />
    );
  }

  it('ウィジェットのグリッドアイテムが外側 cancel の目印を持つ（掴んだらウィジェットが動く）', () => {
    const { container } = renderGroup();
    const marked = container.querySelectorAll(DASHBOARD_WIDGET_SELECTOR);
    expect(marked).toHaveLength(1);
    // 目印の付いたグリッドアイテムがウィジェットの中身（テキストの本文）を包んでいること
    expect(marked[0].textContent).toContain('メモ');
  });

  it('グループの見出しと余白には目印が無い（掴んだらグループが動く）', () => {
    const { container } = renderGroup();
    // 見出し行 — 目印を持つ祖先が無ければ外側のドラッグが通る
    expect(screen.getByText('グループ見出し').closest(DASHBOARD_WIDGET_SELECTOR)).toBeNull();
    // 内側グリッドを包む余白そのもの
    const inner = container.querySelector('[data-dashboard-inner]');
    expect(inner).not.toBeNull();
    expect(inner?.closest(DASHBOARD_WIDGET_SELECTOR)).toBeNull();
  });

  // 選択したものを一時的に前面へ出す挙動は撤去した。重なり順は保存された並び順（配列順）が
  // 常に正で、編集中もそのまま見える。下に潜った要素は「最前面へ」で出す
  it('選択しても z-index で持ち上げない（実際の重なり順を優先する）', () => {
    const selected = renderGroup('w1').container.querySelector(DASHBOARD_WIDGET_SELECTOR);
    const notSelected = renderGroup('other').container.querySelector(DASHBOARD_WIDGET_SELECTOR);

    expect(selected?.className).toBe(notSelected?.className ?? '');
    expect(selected?.className).not.toMatch(/\bz-\d/);
  });

  it('動かせる余地があるウィジェットは掴みをグループへ通さない', () => {
    const { container } = renderGroup();
    expect(container.querySelector(DASHBOARD_PASSTHROUGH_SELECTOR)).toBeNull();
  });
});

/**
 * 「テキスト」「作品リスト」の追加で作られる**単体グループ**は、中身が箱をちょうど埋める
 * （dashboardFactory が innerRows をウィジェットの高さに合わせるため）。この形のウィジェットは
 * 内側グリッド上で動く余地が無く、掴んでも何も起きない箱になってしまうので、掴みをグループへ通す。
 */
describe('箱を埋めきる単体ウィジェットは掴みをグループへ通す', () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(600);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(400);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function renderSolo(widgetLayouts: { x: number; y: number; w: number; h: number }[]) {
    const group: DashboardGroup = {
      id: 'g1',
      layout: { x: 0, y: 0, w: 12, h: 2 },
      innerCols: 12,
      innerRows: 2,
      style: DEFAULT_BOX_STYLE,
      widgets: widgetLayouts.map((layout, i) => ({
        id: `w${i}`,
        type: 'text' as const,
        layout,
        style: DEFAULT_BOX_STYLE,
        text: '',
        size: 'md' as const,
        align: 'left' as const,
        weight: 'normal' as const
      }))
    };
    return render(
      <DashboardGroupBox
        group={group}
        isEditing
        selectedId={null}
        isActive={false}
        onGroupChange={vi.fn()}
        allowOverlap={false}
      />
    );
  }

  it('内側グリッドを埋めきる単体ウィジェットには通す目印が付く', () => {
    const { container } = renderSolo([{ x: 0, y: 0, w: 12, h: 2 }]);
    const item = container.querySelector(DASHBOARD_WIDGET_SELECTOR);
    expect(item).not.toBeNull();
    expect(item?.matches(DASHBOARD_PASSTHROUGH_SELECTOR)).toBe(true);
  });

  it('端に寄っていても埋めきっていなければ通さない（動かす余地があるため）', () => {
    const { container } = renderSolo([{ x: 0, y: 0, w: 6, h: 2 }]);
    expect(container.querySelector(DASHBOARD_PASSTHROUGH_SELECTOR)).toBeNull();
  });

  it('兄弟がいるときは埋めきっていても通さない（重ねた下のウィジェットを掴めなくなるため）', () => {
    const { container } = renderSolo([
      { x: 0, y: 0, w: 12, h: 2 },
      { x: 0, y: 0, w: 4, h: 1 }
    ]);
    expect(container.querySelector(DASHBOARD_PASSTHROUGH_SELECTOR)).toBeNull();
  });
});
