import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LayerPanel } from './LayerPanel';
import { addGroup, addWidget, reorderNode } from '../../../utils/dashboardFactory';
import type { DashboardBody } from '../../../types/dashboard';

type PanelProps = Parameters<typeof LayerPanel>[0];

const COLS = 24;
const EMPTY: DashboardBody = { groups: [] };

/** 見出し付きグループを引数の順に積む。配列順 = 重なり順（後ろほど手前） */
function bodyWithGroups(...titles: string[]): DashboardBody {
  return titles.reduce((body, title) => addGroup(body, COLS, title), EMPTY);
}

/**
 * 2グループ構成。'ヘッダー' に1つ、'本棚' に2つウィジェットを入れる。
 * 返す ID は表示順ではなく **body の配列順**（= 重なり順）で名付ける
 * — 表示は逆順なので、両方の座標系を混ぜると期待値が読めなくなる。
 */
function bodyWithWidgets() {
  const groups = bodyWithGroups('ヘッダー', '本棚');
  const headerId = groups.groups[0].id;
  const shelfId = groups.groups[1].id;
  let body = addWidget(groups, 'text', headerId, COLS);
  body = addWidget(body, 'text', shelfId, COLS);
  body = addWidget(body, 'content-list', shelfId, COLS);
  return {
    body,
    headerId,
    shelfId,
    headerText: body.groups[0].widgets[0].id,
    shelfText: body.groups[1].widgets[0].id,
    shelfList: body.groups[1].widgets[1].id
  };
}

function renderPanel(over: Partial<PanelProps> = {}) {
  // スパイは props と別に持って返す（over と混ぜると型が union に広がり .mock を読めなくなる）
  const onSelect = vi.fn();
  const onBodyChange = vi.fn();
  const onGoToCanvas = vi.fn();
  const props: PanelProps = {
    body: EMPTY,
    allowOverlap: true,
    selectedId: null,
    onSelect,
    onBodyChange,
    onGoToCanvas,
    ...over
  };
  const view = render(<LayerPanel {...props} />);
  /** キャンバス側の選択変化を再現するための差し替え */
  const rerender = (next: Partial<PanelProps>) =>
    view.rerender(<LayerPanel {...props} {...next} />);
  return { onSelect, onBodyChange, onGoToCanvas, rerender };
}

/** onBodyChange が最初に受け取った body */
const changedBody = (onBodyChange: ReturnType<typeof vi.fn>) =>
  onBodyChange.mock.calls[0][0] as DashboardBody;

/** 画面に出ている行の名前を上から順に。行の並び = 重なり順の見え方そのもの */
const rowLabels = () =>
  screen.getAllByTestId('layer-row-label').map((el) => el.textContent?.trim() ?? '');

describe('LayerPanel の並び', () => {
  it('上ほど最前面になるよう、グループを配列と逆順に並べる', () => {
    renderPanel({ body: bodyWithGroups('最背面', '中間', '最前面') });
    expect(rowLabels()).toEqual(['最前面', '中間', '最背面']);
  });

  it('グループが1つも無ければ空状態を出す', () => {
    renderPanel({ allowOverlap: false });
    expect(screen.getByText('まだ何も置かれていません')).toBeInTheDocument();
    expect(screen.queryAllByTestId('layer-row')).toHaveLength(0);
    // 並べ替える対象が無いので、重なりオフの注記もここでは出さない
    expect(screen.queryByRole('button', { name: 'キャンバス設定へ' })).toBeNull();
  });

  it('見出しの無いグループも省略せず1行として出す（キャンバスの箱と行数を合わせる）', () => {
    renderPanel({ body: addGroup(EMPTY, COLS) });
    expect(rowLabels()).toEqual(['グループ']);
  });
});

describe('LayerPanel の展開', () => {
  it('グループを開くと中のウィジェット行が現れ、閉じると消える', async () => {
    const user = userEvent.setup();
    renderPanel({ body: bodyWithWidgets().body });
    expect(rowLabels()).toEqual(['本棚', 'ヘッダー']);

    await user.click(screen.getByRole('button', { name: '本棚 を展開' }));
    // グループ内も逆順なので、後から足した作品リストが上（前面）に来る
    expect(rowLabels()).toEqual(['本棚', '作品リスト', 'テキスト', 'ヘッダー']);

    await user.click(screen.getByRole('button', { name: '本棚 を折りたたむ' }));
    expect(rowLabels()).toEqual(['本棚', 'ヘッダー']);
  });

  it('複数のグループを同時に開ける', async () => {
    const user = userEvent.setup();
    renderPanel({ body: bodyWithWidgets().body });

    await user.click(screen.getByRole('button', { name: '本棚 を展開' }));
    await user.click(screen.getByRole('button', { name: 'ヘッダー を展開' }));
    expect(rowLabels()).toEqual(['本棚', '作品リスト', 'テキスト', 'ヘッダー', 'テキスト']);
  });

  it('ウィジェットを持たないグループにはシェブロンを出さない', () => {
    renderPanel({ body: bodyWithGroups('空') });
    expect(screen.queryByRole('button', { name: '空 を展開' })).toBeNull();
  });
});

describe('LayerPanel の選択', () => {
  it('行をクリックすると onSelect にその ID を渡す', async () => {
    const user = userEvent.setup();
    const { body, shelfId } = bodyWithWidgets();
    const props = renderPanel({ body });

    await user.click(screen.getAllByTestId('layer-row')[0]);
    expect(props.onSelect).toHaveBeenCalledWith(shelfId);
  });

  it('選択中の行を aria-current で示す', () => {
    const { body, headerId } = bodyWithWidgets();
    renderPanel({ body, selectedId: headerId });

    const rows = screen.getAllByTestId('layer-row');
    expect(rows[0]).not.toHaveAttribute('aria-current');
    expect(rows[1]).toHaveAttribute('aria-current', 'true');
  });

  // 印を親グループ行に付けてしまう取り違え（枝の振り分けで group.id を渡す）は、
  // グループ行だけを見るテストでは素通りする。ウィジェット行そのものを見て塞ぐ
  it('選択中がウィジェットなら、親グループ行ではなくそのウィジェット行に印が付く', () => {
    const { body, shelfText } = bodyWithWidgets();
    renderPanel({ body, selectedId: shelfText });

    // 行の並びは [本棚, 作品リスト, テキスト, ヘッダー]。選択中は '本棚' の中の 'テキスト'
    expect(rowLabels()).toEqual(['本棚', '作品リスト', 'テキスト', 'ヘッダー']);
    const rows = screen.getAllByTestId('layer-row');
    expect(rows[2]).toHaveAttribute('aria-current', 'true');
    expect(rows[2]).toHaveAttribute('data-layer-selected', 'true');
    expect(rows[0]).not.toHaveAttribute('aria-current');
    expect(rows[1]).not.toHaveAttribute('aria-current');
  });

  it('ウィジェット行をクリックすると、そのウィジェットの ID で onSelect を呼ぶ', async () => {
    const user = userEvent.setup();
    const { body, shelfText, shelfList } = bodyWithWidgets();
    // 選択中のウィジェットがある = 親が開いた状態でマウントされる
    const props = renderPanel({ body, selectedId: shelfText });

    // 選択行ではない方のウィジェット行を押す（選択済みの行だと ID を取り違えても気づけない）
    await user.click(screen.getAllByTestId('layer-row')[1]);
    expect(props.onSelect).toHaveBeenCalledWith(shelfList);
  });

  // Radix の TabsContent は非アクティブタブをアンマウントするため、レイヤータブは
  // 「何かを選んだ後に初めてマウントされる」のが普通。初期値で開いておかないと、
  // 開いた瞬間に選択行が畳まれたまま = この機能の意図が満たせない
  it('選択中がウィジェットなら、マウントした時点で親グループが開いている', () => {
    const { body, shelfText } = bodyWithWidgets();
    renderPanel({ body, selectedId: shelfText });
    expect(rowLabels()).toEqual(['本棚', '作品リスト', 'テキスト', 'ヘッダー']);
  });

  it('キャンバス側で別グループのウィジェットが選ばれたら、その親も自動で開く', () => {
    const { body, shelfText, headerText } = bodyWithWidgets();
    const { rerender } = renderPanel({ body, selectedId: shelfText });

    rerender({ selectedId: headerText });
    expect(rowLabels()).toEqual(['本棚', '作品リスト', 'テキスト', 'ヘッダー', 'テキスト']);
  });

  it('選択された行が折り畳みの外にあっても見えるようスクロールする', () => {
    // setup.ts が prototype へ入れた共有モックを spyOn は再ラップせずそのまま返すため、
    // 先行テストの呼び出しが残っている。この描画ぶんだけ数えるのでクリアしてから測る
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView').mockClear();
    const { body, headerId } = bodyWithWidgets();
    renderPanel({ body, selectedId: headerId });

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.instances[0]).toBe(screen.getAllByTestId('layer-row')[1]);
  });
});

describe('LayerPanel の並べ替え', () => {
  /** onBodyChange が受け取った body のグループ見出しを配列順（= 重なり順）で取り出す */
  const changedTitles = (body: DashboardBody) => body.groups.map((g) => g.title);

  it('↑ は前面へ動かす（一覧では上が最前面）', async () => {
    const user = userEvent.setup();
    const body = bodyWithGroups('最背面', '中間', '最前面');
    const props = renderPanel({ body });

    await user.click(screen.getByRole('button', { name: '中間 を前面へ' }));

    // 前面 = 配列の後ろ。中間が最前面と入れ替わる
    expect(changedTitles(changedBody(props.onBodyChange))).toEqual(['最背面', '最前面', '中間']);
    expect(props.onBodyChange).toHaveBeenCalledWith(
      reorderNode(body, body.groups[1].id, 'forward')
    );
  });

  it('↓ は背面へ動かす', async () => {
    const user = userEvent.setup();
    const body = bodyWithGroups('最背面', '中間', '最前面');
    const props = renderPanel({ body });

    await user.click(screen.getByRole('button', { name: '中間 を背面へ' }));

    expect(changedTitles(changedBody(props.onBodyChange))).toEqual(['中間', '最背面', '最前面']);
  });

  it('最前面の行では ↑ を無効化する', () => {
    renderPanel({ body: bodyWithGroups('最背面', '最前面') });
    expect(screen.getByRole('button', { name: '最前面 を前面へ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '最前面 を背面へ' })).toBeEnabled();
  });

  it('最背面の行では ↓ を無効化する', () => {
    renderPanel({ body: bodyWithGroups('最背面', '最前面') });
    expect(screen.getByRole('button', { name: '最背面 を背面へ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '最背面 を前面へ' })).toBeEnabled();
  });

  it('グループ内のウィジェットも同じ規則で並べ替える', async () => {
    const user = userEvent.setup();
    const { body, shelfText } = bodyWithWidgets();
    // 選択中のウィジェットがある = 親が開いた状態でマウントされる
    const props = renderPanel({ body, selectedId: shelfText });

    await user.click(screen.getByRole('button', { name: 'テキスト を前面へ' }));

    const next = changedBody(props.onBodyChange);
    expect(next.groups[1].widgets.map((w) => w.type)).toEqual(['content-list', 'text']);
    // 他のグループには手を触れない
    expect(next.groups[0]).toBe(body.groups[0]);
  });
});

describe('LayerPanel の重なりオフ注記', () => {
  it('allowOverlap=false のとき注記を出し、「キャンバス設定へ」で onGoToCanvas を呼ぶ', async () => {
    const user = userEvent.setup();
    const props = renderPanel({ body: bodyWithGroups('A'), allowOverlap: false });

    expect(screen.getByText(/重なりは現在オフ/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'キャンバス設定へ' }));
    expect(props.onGoToCanvas).toHaveBeenCalled();
  });

  it('allowOverlap=true なら注記を出さない', () => {
    renderPanel({ body: bodyWithGroups('A') });
    expect(screen.queryByText(/重なりは現在オフ/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'キャンバス設定へ' })).toBeNull();
  });
});
