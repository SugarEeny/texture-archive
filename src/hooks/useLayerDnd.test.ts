import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ClientRect, CollisionDetection, DragEndEvent, DragStartEvent } from '@dnd-kit/core';
import { sameContainerCollision, useLayerDnd } from './useLayerDnd';
import { addGroup, addWidget } from '../utils/dashboardFactory';
import type { DashboardBody } from '../types/dashboard';

const COLS = 24;
const EMPTY: DashboardBody = { groups: [] };

/**
 * 2グループ構成。'ヘッダー' に1つ、'本棚' に2つウィジェットを入れる。
 * 名前は表示順ではなく **body の配列順**（= 重なり順）で付ける。
 */
function fixture() {
  let body = addGroup(addGroup(EMPTY, COLS, 'ヘッダー'), COLS, '本棚');
  const headerId = body.groups[0].id;
  const shelfId = body.groups[1].id;
  body = addWidget(body, 'text', headerId, COLS);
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

/**
 * dnd-kit のイベントは測定結果を含む大きなオブジェクトだが、このフックが読むのは ID だけ。
 * 実測値まで組むとテストが dnd-kit の内部構造に張り付くので、読む分だけ作って被せる。
 */
const dragStart = (id: string) => ({ active: { id } }) as unknown as DragStartEvent;
const dragEnd = (activeId: string, overId: string | null) =>
  ({
    active: { id: activeId },
    over: overId === null ? null : { id: overId }
  }) as unknown as DragEndEvent;

function renderDnd(body: DashboardBody) {
  const onBodyChange = vi.fn();
  const { result } = renderHook(() => useLayerDnd({ body, onBodyChange }));
  return { result, onBodyChange };
}

/** onBodyChange が最初に受け取った body */
const changedBody = (onBodyChange: ReturnType<typeof vi.fn>) =>
  onBodyChange.mock.calls[0][0] as DashboardBody;

describe('useLayerDnd の drop 制限', () => {
  it('何も掴んでいないうちは、どの行も drop 対象のまま', () => {
    const { headerId, shelfId, body } = fixture();
    const { result } = renderDnd(body);

    expect(result.current.dropDisabled('group', shelfId)).toBe(false);
    expect(result.current.dropDisabled('widget', shelfId)).toBe(false);
    expect(result.current.dropDisabled('widget', headerId)).toBe(false);
  });

  // 階層越えは moveLayerNode が no-op にするが、それだけだと「入りそうに見えて入らない」。
  // 掴んだ瞬間に候補から外して、落とせない場所を見た目でも示す
  it('グループを掴んでいる間は、ウィジェット行を drop 対象から外す', () => {
    const { headerId, shelfId, body } = fixture();
    const { result } = renderDnd(body);

    act(() => result.current.handleDragStart(dragStart(shelfId)));

    expect(result.current.dropDisabled('group', shelfId)).toBe(false);
    expect(result.current.dropDisabled('group', headerId)).toBe(false);
    expect(result.current.dropDisabled('widget', shelfId)).toBe(true);
    expect(result.current.dropDisabled('widget', headerId)).toBe(true);
  });

  it('ウィジェットを掴んでいる間は、同じグループのウィジェット行だけ残す', () => {
    const { headerId, shelfId, shelfText, body } = fixture();
    const { result } = renderDnd(body);

    act(() => result.current.handleDragStart(dragStart(shelfText)));

    expect(result.current.dropDisabled('widget', shelfId)).toBe(false);
    // 別グループのウィジェット列も、全てのグループ行も落とせない
    expect(result.current.dropDisabled('widget', headerId)).toBe(true);
    expect(result.current.dropDisabled('group', shelfId)).toBe(true);
    expect(result.current.dropDisabled('group', headerId)).toBe(true);
  });

  it('body に無い ID を掴んでも制限をかけない（掴めていないのと同じ扱い）', () => {
    const { shelfId, body } = fixture();
    const { result } = renderDnd(body);

    act(() => result.current.handleDragStart(dragStart('missing')));

    expect(result.current.dropDisabled('widget', shelfId)).toBe(false);
    expect(result.current.dropDisabled('group', shelfId)).toBe(false);
  });

  it('ドラッグを終えると制限が外れる', () => {
    const { headerId, shelfId, body } = fixture();
    const { result } = renderDnd(body);

    act(() => result.current.handleDragStart(dragStart(shelfId)));
    act(() => result.current.handleDragEnd(dragEnd(shelfId, headerId)));

    expect(result.current.dropDisabled('widget', shelfId)).toBe(false);
    expect(result.current.dropDisabled('group', shelfId)).toBe(false);
  });

  // 掴んだまま Esc を押す / 枠の外で離す経路。ここで戻し忘れると全行が落とせなくなる
  it('ドラッグを中断しても制限が外れる', () => {
    const { shelfId, shelfText, body } = fixture();
    const { result } = renderDnd(body);

    act(() => result.current.handleDragStart(dragStart(shelfText)));
    act(() => result.current.handleDragCancel());

    expect(result.current.dropDisabled('widget', shelfId)).toBe(false);
    expect(result.current.dropDisabled('group', shelfId)).toBe(false);
  });
});

describe('useLayerDnd の並べ替え', () => {
  it('グループ同士なら並べ替えた body を渡す', () => {
    const { headerId, shelfId, body } = fixture();
    const { result, onBodyChange } = renderDnd(body);

    act(() => result.current.handleDragEnd(dragEnd(shelfId, headerId)));

    expect(changedBody(onBodyChange).groups.map((g) => g.title)).toEqual(['本棚', 'ヘッダー']);
  });

  it('同じグループのウィジェット同士なら並べ替えた body を渡す', () => {
    const { shelfText, shelfList, body } = fixture();
    const { result, onBodyChange } = renderDnd(body);

    act(() => result.current.handleDragEnd(dragEnd(shelfList, shelfText)));

    const next = changedBody(onBodyChange);
    expect(next.groups[1].widgets.map((w) => w.type)).toEqual(['content-list', 'text']);
    // 他のグループには手を触れない
    expect(next.groups[0]).toBe(body.groups[0]);
  });

  // moveLayerNode は階層越えを「同じ body を返す」で表す。呼び出し側がそれを見ずに毎回
  // 保存すると、何も変わっていない body で保存が走り、履歴も差分も汚れる
  it('階層を越える組み合わせでは onBodyChange を呼ばない', () => {
    const { headerId, shelfId, headerText, shelfText, body } = fixture();
    const { result, onBodyChange } = renderDnd(body);

    // グループ → ウィジェット / ウィジェット → グループ / 別グループのウィジェット同士
    act(() => result.current.handleDragEnd(dragEnd(shelfId, shelfText)));
    act(() => result.current.handleDragEnd(dragEnd(shelfText, headerId)));
    act(() => result.current.handleDragEnd(dragEnd(shelfText, headerText)));

    expect(onBodyChange).not.toHaveBeenCalled();
  });

  it('同じ行の上で離しても onBodyChange を呼ばない', () => {
    const { shelfId, body } = fixture();
    const { result, onBodyChange } = renderDnd(body);

    act(() => result.current.handleDragEnd(dragEnd(shelfId, shelfId)));

    expect(onBodyChange).not.toHaveBeenCalled();
  });

  it('どの行の上でもない場所で離したら何もしない', () => {
    const { shelfId, body } = fixture();
    const { result, onBodyChange } = renderDnd(body);

    act(() => result.current.handleDragStart(dragStart(shelfId)));
    act(() => result.current.handleDragEnd(dragEnd(shelfId, null)));

    expect(onBodyChange).not.toHaveBeenCalled();
    // 掴んでいた記録は落とす（次のドラッグまで制限が残らないこと）
    expect(result.current.dropDisabled('widget', shelfId)).toBe(false);
  });
});

describe('sameContainerCollision', () => {
  const rectAt = (top: number): ClientRect => ({
    top,
    bottom: top + 10,
    left: 0,
    right: 100,
    width: 100,
    height: 10
  });

  /**
   * closestCenter が読む値（矩形と候補一覧）だけを組み立てる。dnd-kit は測定結果を
   * 引数で受け取る設計なので、DOM を用意しなくても衝突判定そのものを検証できる。
   */
  function collisionArgs(
    activeContainer: string,
    entries: { id: string; container: string; top: number }[]
  ) {
    return {
      active: { id: 'dragged', data: { current: { container: activeContainer } } },
      collisionRect: rectAt(0),
      droppableRects: new Map(entries.map((e) => [e.id, rectAt(e.top)])),
      droppableContainers: entries.map((e) => ({
        id: e.id,
        data: { current: { container: e.container } }
      })),
      pointerCoordinates: null
    } as unknown as Parameters<CollisionDetection>[0];
  }

  /** グループ行 / 2グループぶんのウィジェット行が混ざった状態。最近傍は常に別階層の 'グループA' */
  const entries = [
    { id: 'グループA', container: 'groups', top: 0 },
    { id: '本棚の1件目', container: '本棚', top: 100 },
    { id: '本棚の2件目', container: '本棚', top: 200 },
    { id: 'ヘッダーの1件目', container: 'ヘッダー', top: 5 }
  ];

  // 絞らないと closestCenter が DndContext 内の全 droppable から最近傍を返すので、
  // ウィジェットを掴んでいるのにグループ列へプレースホルダが飛ぶ
  it('掴んでいる行と同じ階層の候補だけを返す', () => {
    const collisions = sameContainerCollision(collisionArgs('本棚', entries));
    expect(collisions.map((c) => c.id)).toEqual(['本棚の1件目', '本棚の2件目']);
  });

  it('グループを掴んでいるときはグループ行だけを返す', () => {
    const collisions = sameContainerCollision(collisionArgs('groups', entries));
    expect(collisions.map((c) => c.id)).toEqual(['グループA']);
  });

  it('同じ階層に候補が無ければ何も返さない（近いからと別階層へ吸い付かない）', () => {
    const collisions = sameContainerCollision(collisionArgs('空のグループ', entries));
    expect(collisions).toEqual([]);
  });
});
