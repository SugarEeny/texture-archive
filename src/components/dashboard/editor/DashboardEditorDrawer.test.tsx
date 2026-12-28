import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DashboardEditorDrawer } from './DashboardEditorDrawer';
import { addGroup, addWidget } from '../../../utils/dashboardFactory';
import type { DashboardDetail } from '../../../types/dashboard';

function makeDashboard(over: Partial<DashboardDetail> = {}): DashboardDetail {
  return {
    id: 'd1',
    name: 'ホーム',
    icon: 'layout-dashboard',
    isPublic: false,
    sortOrder: 0,
    cols: 24,
    fitMode: 'scroll',
    rowHeight: 40,
    rows: 16,
    allowOverlap: false,
    isOwner: true,
    ownerName: 'わたし',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    body: { groups: [] },
    ...over
  };
}

interface HarnessProps {
  initial: DashboardDetail;
  initialSelectedId?: string | null;
  onChangeSpy: (next: DashboardDetail) => void;
}

/** ドロワーは制御コンポーネントなので、親の state を持つ器を挟んで実際の編集フローを再現する */
function Harness({ initial, initialSelectedId = null, onChangeSpy }: HarnessProps) {
  const [dashboard, setDashboard] = useState(initial);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  return (
    <DashboardEditorDrawer
      open
      onClose={vi.fn()}
      dashboard={dashboard}
      selectedId={selectedId}
      onSelect={setSelectedId}
      onChange={(next) => {
        onChangeSpy(next);
        setDashboard(next);
      }}
    />
  );
}

const setup = (props: Omit<HarnessProps, 'onChangeSpy'>) => {
  const onChangeSpy = vi.fn();
  const user = userEvent.setup();
  render(<Harness {...props} onChangeSpy={onChangeSpy} />);
  return { onChangeSpy, user };
};

/** いま開いているタブの見出し。タブが増えたので名前で決め打ちしない */
const activeTab = () =>
  screen.getAllByRole('tab').find((t) => t.getAttribute('data-state') === 'active')?.textContent;

describe('DashboardEditorDrawer 骨格', () => {
  it('open=false なら何も描かない', () => {
    render(
      <DashboardEditorDrawer
        open={false}
        onClose={vi.fn()}
        dashboard={makeDashboard()}
        selectedId={null}
        onSelect={vi.fn()}
        onChange={vi.fn()}
      />
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('閉じるボタンで onClose を呼ぶ', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <DashboardEditorDrawer
        open
        onClose={onClose}
        dashboard={makeDashboard()}
        selectedId={null}
        onSelect={vi.fn()}
        onChange={vi.fn()}
      />
    );
    await user.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('4つのタブを切り替えられる', async () => {
    const { user } = setup({ initial: makeDashboard() });

    // 既定は「追加」
    expect(screen.getByRole('tab', { name: '追加' })).toHaveAttribute('data-state', 'active');
    expect(screen.getByRole('button', { name: 'グループを追加' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '選択中' }));
    expect(screen.getByText('キャンバス上の要素を選ぶと、ここで設定できます')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'キャンバス' }));
    expect(screen.getByLabelText('名前')).toHaveValue('ホーム');

    await user.click(screen.getByRole('tab', { name: 'レイヤー' }));
    expect(screen.getByText('まだ何も置かれていません')).toBeInTheDocument();
  });
});

describe('DashboardEditorDrawer 最小化', () => {
  const renderDrawer = (onMinimizedChange = vi.fn()) => {
    const user = userEvent.setup();
    render(
      <DashboardEditorDrawer
        open
        onClose={vi.fn()}
        dashboard={makeDashboard()}
        selectedId={null}
        onSelect={vi.fn()}
        onChange={vi.fn()}
        onMinimizedChange={onMinimizedChange}
      />
    );
    return { user, onMinimizedChange };
  };

  it('最小化するとタブが畳まれ、掴んで戻せる', async () => {
    const { user } = renderDrawer();

    await user.click(screen.getByRole('button', { name: '最小化' }));
    expect(screen.queryByRole('tab', { name: '追加' })).toBeNull();

    await user.click(screen.getByRole('button', { name: '編集パネルを開く' }));
    expect(screen.getByRole('tab', { name: '追加' })).toBeInTheDocument();
  });

  it('ヘッダーをクリックしても最小化し、掴んで戻せる', async () => {
    const { user } = renderDrawer();
    const header = screen.getByRole('button', { name: 'ダッシュボードを編集' });
    expect(header).toHaveAttribute('aria-expanded', 'true');

    await user.click(header);
    expect(screen.queryByRole('tab', { name: '追加' })).toBeNull();

    await user.click(screen.getByRole('button', { name: '編集パネルを開く' }));
    expect(screen.getByRole('tab', { name: '追加' })).toBeInTheDocument();
  });

  it('ヘッダーはキーボードでも操作できる', async () => {
    const { user } = renderDrawer();
    screen.getByRole('button', { name: 'ダッシュボードを編集' }).focus();

    await user.keyboard('{Enter}');
    expect(screen.queryByRole('tab', { name: '追加' })).toBeNull();

    screen.getByRole('button', { name: '編集パネルを開く' }).focus();
    await user.keyboard(' ');
    expect(screen.getByRole('tab', { name: '追加' })).toBeInTheDocument();
  });

  // ヘッダー全体が押せるようになったので、中の ✕ が閉じると同時に畳まないことを固定する
  it('✕ を押しても最小化トグルは起きない', async () => {
    const onClose = vi.fn();
    const onMinimizedChange = vi.fn();
    const user = userEvent.setup();
    render(
      <DashboardEditorDrawer
        open
        onClose={onClose}
        dashboard={makeDashboard()}
        selectedId={null}
        onSelect={vi.fn()}
        onChange={vi.fn()}
        onMinimizedChange={onMinimizedChange}
      />
    );

    await user.click(screen.getByRole('button', { name: '閉じる' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('tab', { name: '追加' })).toBeInTheDocument();
    expect(onMinimizedChange).toHaveBeenLastCalledWith(false);
  });

  // 親（DashboardPage）は本文の右余白をドロワー幅ぶん空けているので、畳んだことを知る必要がある
  it('最小化の状態を onMinimizedChange で外へ伝える', async () => {
    const { user, onMinimizedChange } = renderDrawer();
    expect(onMinimizedChange).toHaveBeenLastCalledWith(false);

    await user.click(screen.getByRole('button', { name: '最小化' }));
    expect(onMinimizedChange).toHaveBeenLastCalledWith(true);

    await user.click(screen.getByRole('button', { name: '編集パネルを開く' }));
    expect(onMinimizedChange).toHaveBeenLastCalledWith(false);
  });
});

describe('DashboardEditorDrawer 追加タブ', () => {
  it('ウィジェットを足すと onChange が呼ばれ、選択が新しいウィジェットへ移る', async () => {
    const { onChangeSpy, user } = setup({ initial: makeDashboard() });

    await user.click(screen.getByRole('button', { name: '作品リスト' }));

    expect(onChangeSpy).toHaveBeenCalledTimes(1);
    const body = onChangeSpy.mock.calls[0][0].body;
    expect(body.groups).toHaveLength(1);
    expect(body.groups[0].widgets[0].type).toBe('content-list');
    // 選択が移り、そのまま設定できるよう「選択中」タブへ切り替わる
    expect(screen.getByRole('tab', { name: '選択中' })).toHaveAttribute('data-state', 'active');
    expect(screen.getByText('表示形式')).toBeInTheDocument();
  });

  it('グループを選択中なら、その中へ追加する', async () => {
    const initial = makeDashboard({ body: addGroup({ groups: [] }, 24, 'お気に入り') });
    const groupId = initial.body.groups[0].id;
    const { onChangeSpy, user } = setup({ initial, initialSelectedId: groupId });

    await user.click(screen.getByRole('tab', { name: '追加' }));
    await user.click(screen.getByRole('button', { name: 'テキスト' }));

    const body = onChangeSpy.mock.calls[0][0].body;
    expect(body.groups).toHaveLength(1);
    expect(body.groups[0].widgets).toHaveLength(1);
  });

  it('グループを追加できる', async () => {
    const { onChangeSpy, user } = setup({ initial: makeDashboard() });
    await user.click(screen.getByRole('button', { name: 'グループを追加' }));
    expect(onChangeSpy.mock.calls[0][0].body.groups).toHaveLength(1);
  });
});

describe('DashboardEditorDrawer 選択中タブ', () => {
  const withWidget = () => {
    const body = addWidget({ groups: [] }, 'content-list', null, 24);
    return { dashboard: makeDashboard({ body }), widgetId: body.groups[0].widgets[0].id };
  };

  it('未選択なら空状態を出す', async () => {
    const { user } = setup({ initial: makeDashboard() });
    await user.click(screen.getByRole('tab', { name: '選択中' }));
    expect(screen.getByText('キャンバス上の要素を選ぶと、ここで設定できます')).toBeInTheDocument();
  });

  it('作品リストの表示形式を変えると onChange が呼ばれる', async () => {
    const { dashboard, widgetId } = withWidget();
    const { onChangeSpy, user } = setup({ initial: dashboard, initialSelectedId: widgetId });

    await user.click(screen.getByRole('tab', { name: '選択中' }));
    await user.click(screen.getByText('リスト'));

    const widget = onChangeSpy.mock.calls[0][0].body.groups[0].widgets[0];
    expect(widget).toMatchObject({ type: 'content-list', display: 'row' });
  });

  // カード / リストは ContentCard / ContentRow の実体をそのまま使い、タイトルもバッジも
  // 常に出す。切り替えても何も起きない状態を見せないよう、効かないときは無効化する
  it('タイル以外の表示形式では、タイトル/バッジのスイッチを理由付きで無効にする', async () => {
    const { dashboard, widgetId } = withWidget();
    const { user } = setup({ initial: dashboard, initialSelectedId: widgetId });

    await user.click(screen.getByRole('tab', { name: '選択中' }));
    expect(screen.getByRole('switch', { name: 'タイトルを表示' })).toBeEnabled();

    await user.click(screen.getByText('リスト'));

    expect(screen.getByRole('switch', { name: 'タイトルを表示' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'バッジを表示' })).toBeDisabled();
    expect(screen.getAllByText('タイル表示のときだけ効きます')).toHaveLength(2);
  });

  // 単体ウィジェットは見出し無しの透明グループごと畳まれる（removeNode の仕様。
  // 残すと何も見えない空グループがキャンバスに溜まる）
  it('削除すると body から消え、選択も外れる', async () => {
    const { dashboard, widgetId } = withWidget();
    const { onChangeSpy, user } = setup({ initial: dashboard, initialSelectedId: widgetId });

    await user.click(screen.getByRole('tab', { name: '選択中' }));
    await user.click(screen.getByRole('button', { name: '削除' }));

    expect(onChangeSpy.mock.calls[0][0].body.groups).toHaveLength(0);
    expect(screen.getByText('キャンバス上の要素を選ぶと、ここで設定できます')).toBeInTheDocument();
  });

  it('見出しのあるグループからウィジェットを消しても、グループは残る', async () => {
    const withGroup = addGroup({ groups: [] }, 24, 'お気に入り');
    const body = addWidget(withGroup, 'content-list', withGroup.groups[0].id, 24);
    const { onChangeSpy, user } = setup({
      initial: makeDashboard({ body }),
      initialSelectedId: body.groups[0].widgets[0].id
    });

    await user.click(screen.getByRole('tab', { name: '選択中' }));
    await user.click(screen.getByRole('button', { name: '削除' }));

    const groups = onChangeSpy.mock.calls[0][0].body.groups;
    expect(groups).toHaveLength(1);
    expect(groups[0].widgets).toHaveLength(0);
  });

  it('グループを選ぶと見出しと内側の列数を編集できる', async () => {
    const body = addGroup({ groups: [] }, 24, 'お気に入り');
    const { onChangeSpy, user } = setup({
      initial: makeDashboard({ body }),
      initialSelectedId: body.groups[0].id
    });

    await user.click(screen.getByRole('tab', { name: '選択中' }));
    expect(screen.getByLabelText('見出し')).toHaveValue('お気に入り');

    await user.click(screen.getByRole('button', { name: '高さを中身に合わせる' }));
    expect(onChangeSpy.mock.calls[0][0].body.groups[0].layout.h).toBe(1);
  });

  it('グループの内側の行数を増やせる（中身が箱をはみ出すのを直す手段）', async () => {
    const body = addGroup({ groups: [] }, 24, 'お気に入り');
    const { onChangeSpy, user } = setup({
      initial: makeDashboard({ body }),
      initialSelectedId: body.groups[0].id
    });

    await user.click(screen.getByRole('tab', { name: '選択中' }));
    await user.click(screen.getByRole('button', { name: '内側の行数を増やす' }));

    expect(onChangeSpy.mock.calls[0][0].body.groups[0].innerRows).toBe(
      body.groups[0].innerRows + 1
    );
  });

  // キャンバスの列数と同じ理屈。内側の分解能を上げただけで中身が痩せてはいけない
  it('グループの内側の列数を変えると、ウィジェットの座標も掛け直す', async () => {
    const withGroup = addGroup({ groups: [] }, 24, 'お気に入り');
    const body = addWidget(withGroup, 'content-list', withGroup.groups[0].id, 24);
    expect(body.groups[0].innerCols).toBe(12);
    expect(body.groups[0].widgets[0].layout.w).toBe(12);

    const { onChangeSpy, user } = setup({
      initial: makeDashboard({ body }),
      initialSelectedId: body.groups[0].id
    });

    await user.click(screen.getByRole('tab', { name: '選択中' }));
    await user.click(screen.getByText('24 列'));

    const group = onChangeSpy.mock.calls[0][0].body.groups[0];
    expect(group.innerCols).toBe(24);
    expect(group.widgets[0].layout.w).toBe(24);
  });

  it('グループの内側の行数を減らすと、はみ出したウィジェットを中へ収める', async () => {
    const withGroup = addGroup({ groups: [] }, 24, 'お気に入り');
    const added = addWidget(withGroup, 'content-list', withGroup.groups[0].id, 24);
    // 内側 6 行に対して y=3 / h=3 で下端ぴったり。5 行にすると溢れる
    const group = added.groups[0];
    const body = {
      groups: [
        {
          ...group,
          widgets: [{ ...group.widgets[0], layout: { x: 0, y: 3, w: 12, h: 3 } }]
        }
      ]
    };
    const { onChangeSpy, user } = setup({
      initial: makeDashboard({ body }),
      initialSelectedId: group.id
    });

    await user.click(screen.getByRole('tab', { name: '選択中' }));
    await user.click(screen.getByRole('button', { name: '内側の行数を減らす' }));

    const next = onChangeSpy.mock.calls[0][0].body.groups[0];
    expect(next.innerRows).toBe(5);
    const layout = next.widgets[0].layout;
    expect(layout.y + layout.h).toBeLessThanOrEqual(5);
  });

  // 種別ごとの入力欄は fields/ 配下の各テストで確かめる。ここは振り分けが繋がっていることだけ見る
  it('テキストウィジェットを選ぶと本文の入力欄が出る', async () => {
    const body = addWidget({ groups: [] }, 'text', null, 24);
    const { user } = setup({
      initial: makeDashboard({ body }),
      initialSelectedId: body.groups[0].widgets[0].id
    });

    await user.click(screen.getByRole('tab', { name: '選択中' }));
    expect(screen.getByLabelText('本文')).toBeInTheDocument();
  });
});

// 重なり順は z-index ではなく配列順そのもの（後ろの要素ほど手前に描かれる）
describe('DashboardEditorDrawer 重なり順', () => {
  const twoGroups = () => addGroup(addGroup({ groups: [] }, 24, '奥'), 24, '手前');
  const openSelection = async (body: ReturnType<typeof twoGroups>, selectedId: string) => {
    const view = setup({ initial: makeDashboard({ body }), initialSelectedId: selectedId });
    await view.user.click(screen.getByRole('tab', { name: '選択中' }));
    return view;
  };

  it('最前面へでグループの配列順が入れ替わる', async () => {
    const body = twoGroups();
    const { onChangeSpy, user } = await openSelection(body, body.groups[0].id);

    await user.click(screen.getByRole('button', { name: '最前面へ' }));

    expect(onChangeSpy.mock.calls[0][0].body.groups.map((g: { title: string }) => g.title)).toEqual(
      ['手前', '奥']
    );
  });

  it('背面へで1つだけ奥へ動く', async () => {
    const body = twoGroups();
    const { onChangeSpy, user } = await openSelection(body, body.groups[1].id);

    await user.click(screen.getByRole('button', { name: '背面へ' }));

    expect(onChangeSpy.mock.calls[0][0].body.groups.map((g: { title: string }) => g.title)).toEqual(
      ['手前', '奥']
    );
  });

  it('端に達している向きのボタンは押せない', async () => {
    const body = twoGroups();
    await openSelection(body, body.groups[0].id);

    // 最背面にいるので奥へは動けない
    expect(screen.getByRole('button', { name: '最背面へ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '背面へ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '前面へ' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '最前面へ' })).toBeEnabled();
  });

  it('いま何番目かを見せる', async () => {
    const body = twoGroups();
    await openSelection(body, body.groups[0].id);
    expect(screen.getByText('キャンバス内 2 個中 1 番目（最背面）')).toBeInTheDocument();
  });

  it('ウィジェットはグループ内で並べ替わる', async () => {
    const withGroup = addGroup({ groups: [] }, 24, 'まとめ');
    const groupId = withGroup.groups[0].id;
    const body = [1, 2].reduce((b) => addWidget(b, 'text', groupId, 24), withGroup);
    const [first, second] = body.groups[0].widgets;
    const { onChangeSpy, user } = await openSelection(body, first.id);

    await user.click(screen.getByRole('button', { name: '前面へ' }));

    const widgets = onChangeSpy.mock.calls[0][0].body.groups[0].widgets;
    expect(widgets.map((w: { id: string }) => w.id)).toEqual([second.id, first.id]);
  });
});

describe('DashboardEditorDrawer 選択とタブの連動', () => {
  /** 選択はキャンバス側（ドロワーの外）で起きるので、props を差し替えて再現する */
  const renderWithSelection = (selectedId: string | null, dashboard = makeDashboard()) => {
    const props = {
      open: true as const,
      onClose: vi.fn(),
      dashboard,
      onSelect: vi.fn(),
      onChange: vi.fn()
    };
    const view = render(<DashboardEditorDrawer {...props} selectedId={selectedId} />);
    return {
      user: userEvent.setup(),
      select: (id: string | null) =>
        view.rerender(<DashboardEditorDrawer {...props} selectedId={id} />)
    };
  };

  it('キャンバス上の要素を選ぶと「選択中」タブへ自動で切り替わる', () => {
    const body = addWidget({ groups: [] }, 'content-list', null, 24);
    const { select } = renderWithSelection(null, makeDashboard({ body }));
    expect(activeTab()).toBe('追加');

    select(body.groups[0].widgets[0].id);

    expect(activeTab()).toBe('選択中');
  });

  // 手でタブを移した意図を上書きしない。切り替えるのは selectedId が「変化した」ときだけ
  it('タブを手で戻した後、同じ要素のまま再描画されても勝手に切り替えない', async () => {
    const body = addWidget({ groups: [] }, 'content-list', null, 24);
    const widgetId = body.groups[0].widgets[0].id;
    const { user, select } = renderWithSelection(widgetId, makeDashboard({ body }));
    expect(activeTab()).toBe('選択中');

    await user.click(screen.getByRole('tab', { name: 'キャンバス' }));
    select(widgetId);

    expect(activeTab()).toBe('キャンバス');
  });

  // ツリーを見ながら次の行を選ぶのがこのタブの目的で、飛ぶとツリーが消えて作業が続かない
  it('レイヤータブにいる間は、選択が変わってもタブを動かさない', async () => {
    const body = addWidget({ groups: [] }, 'content-list', null, 24);
    const { user, select } = renderWithSelection(null, makeDashboard({ body }));

    await user.click(screen.getByRole('tab', { name: 'レイヤー' }));
    select(body.groups[0].widgets[0].id);

    expect(activeTab()).toBe('レイヤー');
  });

  it('選択が外れてもタブは動かさない（見ていた設定から追い出さない）', async () => {
    const body = addWidget({ groups: [] }, 'content-list', null, 24);
    const { user, select } = renderWithSelection(
      body.groups[0].widgets[0].id,
      makeDashboard({ body })
    );

    await user.click(screen.getByRole('tab', { name: 'キャンバス' }));
    select(null);

    expect(activeTab()).toBe('キャンバス');
  });
});

describe('DashboardEditorDrawer レイヤータブ', () => {
  const withWidget = () => {
    const body = addWidget({ groups: [] }, 'content-list', null, 24);
    return { body, widgetId: body.groups[0].widgets[0].id };
  };

  it('ツリーの行を押すと選択が移り、タブは動かない', async () => {
    const { body } = withWidget();
    const { user } = setup({ initial: makeDashboard({ body }) });

    await user.click(screen.getByRole('tab', { name: 'レイヤー' }));
    await user.click(screen.getByTestId('layer-row'));

    // 選択は移るがタブは据え置き。移った先は「選択中」タブで設定できる
    expect(activeTab()).toBe('レイヤー');
    await user.click(screen.getByRole('tab', { name: '選択中' }));
    expect(screen.getByText('グループ')).toBeInTheDocument();
  });

  it('重なりがオフなら注記の導線からキャンバスタブへ移れる', async () => {
    const { body } = withWidget();
    const { user } = setup({ initial: makeDashboard({ body, allowOverlap: false }) });

    await user.click(screen.getByRole('tab', { name: 'レイヤー' }));
    await user.click(screen.getByRole('button', { name: 'キャンバス設定へ' }));

    expect(activeTab()).toBe('キャンバス');
  });

  it('重なりが許可されていれば注記を出さない', async () => {
    const { body } = withWidget();
    const { user } = setup({ initial: makeDashboard({ body, allowOverlap: true }) });

    await user.click(screen.getByRole('tab', { name: 'レイヤー' }));

    expect(screen.queryByRole('button', { name: 'キャンバス設定へ' })).not.toBeInTheDocument();
  });
});

describe('DashboardEditorDrawer キャンバスタブ', () => {
  it('表示モードを切り替えると行高↔行数の入力が入れ替わる', async () => {
    const { onChangeSpy, user } = setup({ initial: makeDashboard() });
    await user.click(screen.getByRole('tab', { name: 'キャンバス' }));

    // scroll のときは行の高さ(px)
    expect(screen.getByRole('group', { name: '行の高さ' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '行数' })).toBeNull();

    await user.click(screen.getByText('1画面フィット'));

    expect(onChangeSpy.mock.calls[0][0].fitMode).toBe('fit');
    expect(screen.getByRole('group', { name: '行数' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '行の高さ' })).toBeNull();
  });

  // 列数は座標の分母そのもの。掛け直さないと「48 列にしただけで全部が半分の大きさになる」
  it('列数を変えると、見た目の大きさを保つよう body の座標も同じ onChange で直す', async () => {
    const body = addGroup({ groups: [] }, 24, 'お気に入り');
    expect(body.groups[0].layout.w).toBe(12);

    const { onChangeSpy, user } = setup({ initial: makeDashboard({ body }) });
    await user.click(screen.getByRole('tab', { name: 'キャンバス' }));
    await user.click(screen.getByText('48 列'));

    // メタと body を別々の onChange で返すと、片方だけ保存され得る
    expect(onChangeSpy).toHaveBeenCalledTimes(1);
    const next = onChangeSpy.mock.calls[0][0];
    expect(next.cols).toBe(48);
    expect(next.body.groups[0].layout.w).toBe(24);
  });

  it('1画面フィットで行数を減らすと、はみ出したグループを中へ収める', async () => {
    // 下端ぴったり（y=10 / h=6 で 16 行目まで）に置いたグループ。行数を 15 にすると溢れる
    const base = addGroup({ groups: [] }, 24, '下の方');
    const body = { groups: [{ ...base.groups[0], layout: { x: 0, y: 10, w: 12, h: 6 } }] };
    const { onChangeSpy, user } = setup({
      initial: makeDashboard({ fitMode: 'fit', rows: 16, body })
    });

    await user.click(screen.getByRole('tab', { name: 'キャンバス' }));
    await user.click(screen.getByRole('button', { name: '行数を減らす' }));

    const next = onChangeSpy.mock.calls[0][0];
    expect(next.rows).toBe(15);
    const layout = next.body.groups[0].layout;
    expect(layout.y + layout.h).toBeLessThanOrEqual(15);
  });

  it('重なりを許可を切り替えると allowOverlap が onChange される', async () => {
    const { onChangeSpy, user } = setup({ initial: makeDashboard() });
    await user.click(screen.getByRole('tab', { name: 'キャンバス' }));

    await user.click(screen.getByRole('switch', { name: '重なりを許可' }));

    expect(onChangeSpy.mock.calls[0][0].allowOverlap).toBe(true);
  });

  it('名前を編集すると onChange が呼ばれる', async () => {
    const { onChangeSpy, user } = setup({ initial: makeDashboard() });
    await user.click(screen.getByRole('tab', { name: 'キャンバス' }));

    await user.type(screen.getByLabelText('名前'), '!');

    expect(onChangeSpy.mock.calls.at(-1)?.[0].name).toBe('ホーム!');
  });
});
