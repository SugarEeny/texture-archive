import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DndContext } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { LayerRow, type LayerRowProps } from './LayerRow';
import { addGroup, addWidget, updateWidget } from '../../../utils/dashboardFactory';
import { buildLayerTree } from '../../../utils/dashboardLayers';
import type { LayerGroupNode, LayerWidgetNode } from '../../../utils/dashboardLayers';
import type { DashboardBody } from '../../../types/dashboard';

const COLS = 24;
const EMPTY: DashboardBody = { groups: [] };

/**
 * 表示ノードは実データから buildLayerTree で作る。手組みすると整形（要約の省略や
 * 見出し無しの扱い）が本物とずれ、行が何を渡されるのか分からなくなる。
 */
function makeNodes(text = 'ごあいさつ') {
  let body = addGroup(EMPTY, COLS, '本棚');
  const groupId = body.groups[0].id;
  body = addWidget(body, 'text', groupId, COLS);
  body = updateWidget(body, body.groups[0].widgets[0].id, { text });
  const [group] = buildLayerTree(body);
  return { group, widget: group.widgets[0], groupId };
}

const { group: GROUP, widget: WIDGET } = makeNodes();
/** 見出しを付けずに作ったグループ = ウィジェット追加で自動生成される透明グループ */
const IMPLICIT_GROUP: LayerGroupNode = buildLayerTree(addGroup(EMPTY, COLS))[0];

/** 実ドラッグは jsdom で検証できないので、器だけ被せて表示と操作を見る（AudioQueueRow と同方針） */
function renderRow(props: LayerRowProps) {
  render(
    <DndContext>
      <SortableContext items={[props.node.id]} strategy={verticalListSortingStrategy}>
        <LayerRow {...props} />
      </SortableContext>
    </DndContext>
  );
}

// 種別ごとに Extract して受ける（Partial<union> を spread すると kind が両方に広がって型が合わない）
type GroupRowProps = Extract<LayerRowProps, { kind: 'group' }>;
type WidgetRowProps = Extract<LayerRowProps, { kind: 'widget' }>;

const baseProps = () => ({ isSelected: false, atFront: false, atBack: false, dropDisabled: false });

function renderGroupRow(over: Partial<GroupRowProps> = {}, node: LayerGroupNode = GROUP) {
  // スパイは props と別に返す（over と混ぜると型が union に広がり .mock を読めなくなる）
  const spies = { onSelect: vi.fn(), onMove: vi.fn(), onToggle: vi.fn() };
  const props: GroupRowProps = {
    ...baseProps(),
    ...spies,
    kind: 'group',
    node,
    expanded: false,
    ...over
  };
  renderRow(props);
  return spies;
}

function renderWidgetRow(over: Partial<WidgetRowProps> = {}, node: LayerWidgetNode = WIDGET) {
  const spies = { onSelect: vi.fn(), onMove: vi.fn() };
  const props: WidgetRowProps = {
    ...baseProps(),
    ...spies,
    kind: 'widget',
    node,
    groupId: 'g1',
    ...over
  };
  renderRow(props);
  return spies;
}

describe('LayerRow の表示', () => {
  it('グループ行は見出しと展開シェブロンを出す', () => {
    renderGroupRow();
    expect(screen.getByTestId('layer-row-label')).toHaveTextContent('本棚');
    expect(screen.getByRole('button', { name: '本棚 を展開' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });

  it('展開中のシェブロンは折りたたむ操作になる', () => {
    renderGroupRow({ expanded: true });
    expect(screen.getByRole('button', { name: '本棚 を折りたたむ' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
  });

  it('ウィジェットを持たないグループにはシェブロンを出さない', () => {
    renderGroupRow({}, IMPLICIT_GROUP);
    expect(screen.queryByRole('button', { name: /展開/ })).toBeNull();
  });

  it('見出しの無いグループは「グループ」と出す', () => {
    renderGroupRow({}, IMPLICIT_GROUP);
    expect(screen.getByTestId('layer-row-label')).toHaveTextContent('グループ');
  });

  it('ウィジェット行は種別名と中身の要約を出す', () => {
    renderWidgetRow();
    expect(screen.getByTestId('layer-row-label')).toHaveTextContent('テキスト');
    expect(screen.getByText('ごあいさつ')).toBeInTheDocument();
  });

  it('要約が空なら要約は出さない（行を細らせない）', () => {
    const { widget } = makeNodes('');
    renderWidgetRow({}, widget);
    // 行に出る文字は種別名だけ（アイコン / ボタンは文字を持たない）
    expect(screen.getByTestId('layer-row')).toHaveTextContent(/^テキスト$/);
  });

  it('選択中の行は aria-current で示し、親がスクロール先を引ける目印を持つ', () => {
    renderGroupRow({ isSelected: true });
    const row = screen.getByTestId('layer-row');
    expect(row).toHaveAttribute('aria-current', 'true');
    expect(row).toHaveAttribute('data-layer-selected', 'true');
  });

  it('非選択の行には目印を残さない（querySelector が拾ってしまう）', () => {
    renderGroupRow();
    expect(screen.getByTestId('layer-row')).not.toHaveAttribute('data-layer-selected');
  });
});

describe('LayerRow の操作', () => {
  it('行クリックで onSelect にその ID を渡す', async () => {
    const user = userEvent.setup();
    const props = renderGroupRow();

    await user.click(screen.getByTestId('layer-row'));
    expect(props.onSelect).toHaveBeenCalledWith(GROUP.id);
  });

  it('シェブロンは onToggle だけを呼び、行の選択は起こさない', async () => {
    const user = userEvent.setup();
    const props = renderGroupRow();

    await user.click(screen.getByRole('button', { name: '本棚 を展開' }));
    expect(props.onToggle).toHaveBeenCalledWith(GROUP.id);
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it('↑ は前面へ、↓ は背面へ動かす（上が最前面の並びに合わせる）', async () => {
    const user = userEvent.setup();
    const props = renderWidgetRow();

    await user.click(screen.getByRole('button', { name: 'テキスト を前面へ' }));
    await user.click(screen.getByRole('button', { name: 'テキスト を背面へ' }));

    expect(props.onMove).toHaveBeenNthCalledWith(1, WIDGET.id, 'forward');
    expect(props.onMove).toHaveBeenNthCalledWith(2, WIDGET.id, 'backward');
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it('最前面では ↑ を、最背面では ↓ を無効化する', () => {
    renderGroupRow({ atFront: true, atBack: true });
    expect(screen.getByRole('button', { name: '本棚 を前面へ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '本棚 を背面へ' })).toBeDisabled();
  });

  it('並べ替えつまみを押しても行は選択されない（掴んだだけで選択が飛ぶのを避ける）', async () => {
    const user = userEvent.setup();
    const props = renderGroupRow();

    await user.click(screen.getByRole('button', { name: '本棚 を並べ替え' }));
    expect(props.onSelect).not.toHaveBeenCalled();
  });
});
