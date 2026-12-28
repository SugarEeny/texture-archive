import { describe, it, expect, vi, afterEach } from 'vitest';
import { dashboardBodySchema } from '../../server/helpers/dashboard/schema';
import { DEFAULT_BOX_STYLE } from '../types/dashboard';
import { groupContentRows, rectsOverlap } from './dashboardLayout';
import {
  addGroup,
  addWidget,
  duplicateNode,
  findNewNodeId,
  findNode,
  fitGroupHeight,
  findNodeOrder,
  removeNode,
  reorderNode,
  updateGroup,
  updateNodeStyle,
  updateWidget
} from './dashboardFactory';
import type { DashboardBody } from '../types/dashboard';

const COLS = 24;
const EMPTY: DashboardBody = { groups: [] };

/** 生成物が zod を通ることは保存できることそのものなので、ほぼ全ケースで確かめる */
const expectValid = (body: DashboardBody) => {
  const result = dashboardBodySchema.safeParse(body);
  expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
  // parse 結果と一致する = 既定値の埋め漏れが無い（サーバーが後から足す差分が出ない）
  expect(dashboardBodySchema.parse(body)).toEqual(body);
};

describe('addGroup', () => {
  it('引数の body を破壊せず、新しい body を返す', () => {
    const next = addGroup(EMPTY, COLS, 'お気に入り');
    expect(EMPTY.groups).toHaveLength(0);
    expect(next.groups).toHaveLength(1);
    expectValid(next);
  });

  it('title を渡すと見出し付きのグループになる', () => {
    const next = addGroup(EMPTY, COLS, 'お気に入り');
    expect(next.groups[0].title).toBe('お気に入り');
  });

  it('title 未指定なら見出しを持たない（透明な単体グループ用）', () => {
    const next = addGroup(EMPTY, COLS);
    expect(next.groups[0].title).toBeUndefined();
    expect(next.groups[0].style).toEqual(DEFAULT_BOX_STYLE);
  });

  it('内側グリッドの分解能を明示的に持たせる（ウィジェットの既定サイズと噛み合わせるため）', () => {
    const next = addGroup(EMPTY, COLS);
    expect(next.groups[0].innerCols).toBe(12);
    expect(next.groups[0].innerRows).toBe(6);
  });

  it('続けて追加しても既存グループと重ならない位置に置く', () => {
    const body = addGroup(addGroup(EMPTY, COLS), COLS);
    const [a, b] = body.groups;
    expect(rectsOverlap(a.layout, b.layout)).toBe(false);
    expectValid(body);
  });
});

// LAN の HTTP（http://192.168.x.x）は安全なオリジンでないため crypto.randomUUID が無く、
// グループやウィジェットを足した瞬間に TypeError で落ちていた（TrueNAS で見つけた）
describe('crypto.randomUUID が無い環境', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('グループもウィジェットも足せて、id が重ならない', () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    expect(globalThis.crypto.randomUUID).toBeUndefined();
    const withGroups = addGroup(addGroup(EMPTY, COLS), COLS);
    const [a, b] = withGroups.groups;
    expect(a.id).not.toBe(b.id);
    expectValid(withGroups);
  });
});

describe('addWidget', () => {
  it('groupId=null ならウィジェット1個分の透明な単体グループを作ってそこへ入れる', () => {
    const next = addWidget(EMPTY, 'content-list', null, COLS);
    expect(next.groups).toHaveLength(1);
    expect(next.groups[0].title).toBeUndefined();
    expect(next.groups[0].widgets).toHaveLength(1);
    expect(next.groups[0].widgets[0].type).toBe('content-list');
    expectValid(next);
  });

  it('groupId を渡すとそのグループの中へ入る（グループは増えない）', () => {
    const base = addGroup(EMPTY, COLS, 'お気に入り');
    const groupId = base.groups[0].id;
    const next = addWidget(base, 'text', groupId, COLS);
    expect(next.groups).toHaveLength(1);
    expect(next.groups[0].widgets).toHaveLength(1);
    expect(base.groups[0].widgets).toHaveLength(0);
    expectValid(next);
  });

  it('未知の groupId は単体グループへ倒す（選択が消えた直後の追加で落とさない）', () => {
    const next = addWidget(EMPTY, 'text', 'missing', COLS);
    expect(next.groups).toHaveLength(1);
    expect(next.groups[0].widgets).toHaveLength(1);
  });

  it('種別ごとに既定サイズが違う', () => {
    const list = addWidget(EMPTY, 'content-list', null, COLS).groups[0].widgets[0].layout;
    const single = addWidget(EMPTY, 'content-single', null, COLS).groups[0].widgets[0].layout;
    const text = addWidget(EMPTY, 'text', null, COLS).groups[0].widgets[0].layout;
    expect(list.w).toBe(12);
    expect(list.h).toBe(6);
    expect(single.w).toBe(6);
    expect(text.h).toBe(2);
  });

  it('4種すべてが zod の既定値どおりに作られる', () => {
    for (const type of ['content-list', 'content-single', 'text', 'link'] as const) {
      expectValid(addWidget(EMPTY, type, null, COLS));
    }
  });

  it('単体グループの内側行数はウィジェットの高さに合わせる（箱をちょうど埋める）', () => {
    for (const type of ['content-list', 'content-single', 'text', 'link'] as const) {
      const group = addWidget(EMPTY, type, null, COLS).groups[0];
      expect(group.innerRows).toBe(group.widgets[0].layout.h);
    }
  });

  it('内側行数より高いウィジェットはその行数に収める（はみ出して切れないように）', () => {
    const base = addGroup(EMPTY, COLS);
    const shallow = updateGroup(base, base.groups[0].id, { innerRows: 2 });
    const next = addWidget(shallow, 'content-list', shallow.groups[0].id, COLS);
    expect(next.groups[0].widgets[0].layout.h).toBe(2);
  });

  it('同じグループへ続けて足しても重ならない', () => {
    const base = addWidget(EMPTY, 'text', null, COLS);
    const groupId = base.groups[0].id;
    const next = addWidget(base, 'text', groupId, COLS);
    const [a, b] = next.groups[0].widgets;
    expect(rectsOverlap(a.layout, b.layout)).toBe(false);
    expectValid(next);
  });
});

describe('findNewNodeId', () => {
  it('追加で増えたノードの ID を返す（追加直後に選択させるため）', () => {
    const next = addWidget(EMPTY, 'text', null, COLS);
    expect(findNewNodeId(EMPTY, next)).toBe(next.groups[0].widgets[0].id);
  });

  it('増えていなければ null', () => {
    const base = addGroup(EMPTY, COLS);
    expect(findNewNodeId(base, base)).toBeNull();
  });
});

describe('removeNode', () => {
  it('グループを消すと中のウィジェットも消える', () => {
    const base = addWidget(EMPTY, 'text', null, COLS);
    const next = removeNode(base, base.groups[0].id);
    expect(next.groups).toHaveLength(0);
    expect(base.groups).toHaveLength(1);
    expectValid(next);
  });

  it('見出しのあるグループからウィジェットだけを消せる（空でも箱は残る）', () => {
    const base = addGroup(EMPTY, COLS, 'まとめ');
    const withWidget = addWidget(base, 'text', base.groups[0].id, COLS);
    const next = removeNode(withWidget, withWidget.groups[0].widgets[0].id);

    expect(next.groups).toHaveLength(1);
    expect(next.groups[0].widgets).toHaveLength(0);
    expectValid(next);
  });

  // 回帰防止: 見出し無しの単体グループが残ると、何も見えないのに場所を取る箱が
  // キャンバスに溜まり、掴めるのは小さなドラッグつまみだけになる（実機で発覚）
  it('見出し無しの単体グループは最後のウィジェットを消すと箱ごと畳む', () => {
    const base = addWidget(EMPTY, 'text', null, COLS);
    const next = removeNode(base, base.groups[0].widgets[0].id);

    expect(next.groups).toHaveLength(0);
    expect(base.groups).toHaveLength(1);
    expectValid(next);
  });

  it('複数ウィジェットがあるうちは箱を畳まない', () => {
    const one = addWidget(EMPTY, 'text', null, COLS);
    const groupId = one.groups[0].id;
    const two = addWidget(one, 'text', groupId, COLS);
    const next = removeNode(two, two.groups[0].widgets[0].id);

    expect(next.groups).toHaveLength(1);
    expect(next.groups[0].widgets).toHaveLength(1);
  });

  it('未知の ID は何も変えない', () => {
    const base = addWidget(EMPTY, 'text', null, COLS);
    expect(removeNode(base, 'missing')).toEqual(base);
  });
});

describe('duplicateNode', () => {
  it('ウィジェットを複製して隣の空きへ置く', () => {
    const base = addWidget(EMPTY, 'text', null, COLS);
    const original = base.groups[0].widgets[0];
    const next = duplicateNode(base, original.id, COLS);
    const widgets = next.groups[0].widgets;
    expect(widgets).toHaveLength(2);
    expect(widgets[1].id).not.toBe(original.id);
    expect(rectsOverlap(widgets[0].layout, widgets[1].layout)).toBe(false);
    expectValid(next);
  });

  it('グループを複製すると中身の ID も新採番される（ID 重複で保存できなくなるため）', () => {
    const base = addWidget(EMPTY, 'text', null, COLS);
    const next = duplicateNode(base, base.groups[0].id, COLS);
    expect(next.groups).toHaveLength(2);
    expect(next.groups[1].id).not.toBe(next.groups[0].id);
    expect(next.groups[1].widgets[0].id).not.toBe(next.groups[0].widgets[0].id);
    expect(rectsOverlap(next.groups[0].layout, next.groups[1].layout)).toBe(false);
    expectValid(next);
  });

  it('引数の body を破壊しない', () => {
    const base = addWidget(EMPTY, 'text', null, COLS);
    duplicateNode(base, base.groups[0].id, COLS);
    expect(base.groups).toHaveLength(1);
  });

  it('列数が既定と違っても複製元と同じ幅のまま重ならない位置へ置く', () => {
    // 複製元の幅は既にその列数で表現されているので、既定サイズのような拡縮を掛けてはいけない
    const base = addGroup(EMPTY, 12);
    const next = duplicateNode(base, base.groups[0].id, 12);
    expect(next.groups[1].layout.w).toBe(next.groups[0].layout.w);
    expect(rectsOverlap(next.groups[0].layout, next.groups[1].layout)).toBe(false);
    expectValid(next);
  });

  it('未知の ID は何も変えない', () => {
    const base = addGroup(EMPTY, COLS);
    expect(duplicateNode(base, 'missing', COLS)).toEqual(base);
  });
});

describe('reorderNode（グループ）', () => {
  // 重なり順は配列順そのもの（後ろの要素ほど手前に描かれる）ので、並びを見出しで検証する
  const threeGroups = () =>
    addGroup(addGroup(addGroup(EMPTY, COLS, '奥'), COLS, '中'), COLS, '手前');
  const titles = (body: DashboardBody) => body.groups.map((g) => g.title);
  const idOf = (body: DashboardBody, title: string) =>
    body.groups.find((g) => g.title === title)!.id;

  it('1つ手前へ動かす', () => {
    const base = threeGroups();
    const next = reorderNode(base, idOf(base, '奥'), 'forward');
    expect(titles(next)).toEqual(['中', '奥', '手前']);
    expectValid(next);
  });

  it('1つ奥へ動かす', () => {
    const base = threeGroups();
    const next = reorderNode(base, idOf(base, '手前'), 'backward');
    expect(titles(next)).toEqual(['奥', '手前', '中']);
    expectValid(next);
  });

  it('最前面へ動かす', () => {
    const base = threeGroups();
    const next = reorderNode(base, idOf(base, '奥'), 'front');
    expect(titles(next)).toEqual(['中', '手前', '奥']);
    expectValid(next);
  });

  it('最背面へ動かす', () => {
    const base = threeGroups();
    const next = reorderNode(base, idOf(base, '手前'), 'back');
    expect(titles(next)).toEqual(['手前', '奥', '中']);
    expectValid(next);
  });

  it('既に端にあるものは動かしても変わらない', () => {
    const base = threeGroups();
    for (const [title, move] of [
      ['手前', 'front'],
      ['手前', 'forward'],
      ['奥', 'backward'],
      ['奥', 'back']
    ] as const) {
      expect(titles(reorderNode(base, idOf(base, title), move))).toEqual(titles(base));
    }
  });

  it('引数の body を破壊しない', () => {
    const base = threeGroups();
    reorderNode(base, idOf(base, '奥'), 'front');
    expect(titles(base)).toEqual(['奥', '中', '手前']);
  });

  it('未知の ID は何も変えない', () => {
    const base = threeGroups();
    expect(reorderNode(base, 'missing', 'front')).toEqual(base);
  });
});

describe('reorderNode（ウィジェット）', () => {
  /** 同じグループに3つ。並べ替えはこのグループの中だけで起きる */
  const threeWidgets = () => {
    const base = addGroup(EMPTY, COLS, 'まとめ');
    const groupId = base.groups[0].id;
    return [1, 2, 3].reduce((body) => addWidget(body, 'text', groupId, COLS), base);
  };
  const ids = (body: DashboardBody) => body.groups[0].widgets.map((w) => w.id);

  it('1つ手前へ動かす', () => {
    const base = threeWidgets();
    const [a, b, c] = ids(base);
    const next = reorderNode(base, a, 'forward');
    expect(ids(next)).toEqual([b, a, c]);
    expectValid(next);
  });

  it('最前面 / 最背面へ動かす', () => {
    const base = threeWidgets();
    const [a, b, c] = ids(base);
    expect(ids(reorderNode(base, a, 'front'))).toEqual([b, c, a]);
    expect(ids(reorderNode(base, c, 'back'))).toEqual([c, a, b]);
  });

  it('1つ奥へ動かす', () => {
    const base = threeWidgets();
    const [a, b, c] = ids(base);
    const next = reorderNode(base, c, 'backward');
    expect(ids(next)).toEqual([a, c, b]);
    expectValid(next);
  });

  it('既に端にあるものは動かしても変わらない', () => {
    const base = threeWidgets();
    const [a, , c] = ids(base);
    expect(ids(reorderNode(base, c, 'front'))).toEqual(ids(base));
    expect(ids(reorderNode(base, a, 'back'))).toEqual(ids(base));
  });

  it('引数の body を破壊しない', () => {
    const base = threeWidgets();
    const before = ids(base);
    reorderNode(base, before[0], 'front');
    expect(ids(base)).toEqual(before);
  });

  // グループを跨がない。別グループの並びまで動くと、掴んだ覚えのない箱が前後する
  it('他のグループには触らない', () => {
    const base = addGroup(threeWidgets(), COLS, 'ほか');
    const next = reorderNode(base, ids(base)[0], 'front');
    expect(next.groups[1]).toBe(base.groups[1]);
  });
});

describe('findNodeOrder', () => {
  it('グループはキャンバス内での位置を返す（0 が最背面）', () => {
    const body = addGroup(addGroup(EMPTY, COLS, '奥'), COLS, '手前');
    expect(findNodeOrder(body, body.groups[0].id)).toEqual({ index: 0, total: 2 });
    expect(findNodeOrder(body, body.groups[1].id)).toEqual({ index: 1, total: 2 });
  });

  it('ウィジェットはグループ内での位置を返す', () => {
    const base = addWidget(EMPTY, 'text', null, COLS);
    const body = addWidget(base, 'text', base.groups[0].id, COLS);
    expect(findNodeOrder(body, body.groups[0].widgets[1].id)).toEqual({ index: 1, total: 2 });
  });

  it('未知の ID は null', () => {
    expect(findNodeOrder(EMPTY, 'missing')).toBeNull();
  });
});

describe('findNode', () => {
  it('グループを引ける', () => {
    const base = addGroup(EMPTY, COLS, 'お気に入り');
    const found = findNode(base, base.groups[0].id);
    expect(found?.kind).toBe('group');
    expect(found?.group.title).toBe('お気に入り');
  });

  it('ウィジェットは所属グループ付きで引ける', () => {
    const base = addWidget(EMPTY, 'text', null, COLS);
    const found = findNode(base, base.groups[0].widgets[0].id);
    expect(found?.kind).toBe('widget');
    expect(found?.group.id).toBe(base.groups[0].id);
  });

  it('未知の ID は null', () => {
    expect(findNode(EMPTY, 'missing')).toBeNull();
  });
});

describe('updateNodeStyle', () => {
  it('グループのスタイルを差し替える', () => {
    const base = addGroup(EMPTY, COLS);
    const next = updateNodeStyle(base, base.groups[0].id, {
      ...DEFAULT_BOX_STYLE,
      surface: 'card'
    });
    expect(next.groups[0].style.surface).toBe('card');
    expect(base.groups[0].style.surface).toBe('none');
    expectValid(next);
  });

  it('ウィジェットのスタイルを差し替える', () => {
    const base = addWidget(EMPTY, 'text', null, COLS);
    const next = updateNodeStyle(base, base.groups[0].widgets[0].id, {
      ...DEFAULT_BOX_STYLE,
      radius: 'full'
    });
    expect(next.groups[0].widgets[0].style.radius).toBe('full');
    expectValid(next);
  });
});

describe('updateGroup', () => {
  it('見出しと内側グリッドの分解能を部分更新する', () => {
    const base = addGroup(EMPTY, COLS);
    const next = updateGroup(base, base.groups[0].id, {
      title: '積読',
      innerCols: 24,
      innerRows: 12
    });
    expect(next.groups[0].title).toBe('積読');
    expect(next.groups[0].innerCols).toBe(24);
    expect(next.groups[0].innerRows).toBe(12);
    expectValid(next);
  });

  it('空文字の見出しは「見出し無し」として保存する', () => {
    const base = addGroup(EMPTY, COLS, 'お気に入り');
    const next = updateGroup(base, base.groups[0].id, { title: '' });
    expect(next.groups[0].title).toBeUndefined();
    expectValid(next);
  });
});

describe('updateWidget', () => {
  it('ウィジェット固有の設定を部分更新する', () => {
    const base = addWidget(EMPTY, 'content-list', null, COLS);
    const id = base.groups[0].widgets[0].id;
    const next = updateWidget(base, id, { display: 'row', limit: 5 });
    const widget = next.groups[0].widgets[0];
    expect(widget.type).toBe('content-list');
    expect(widget).toMatchObject({ display: 'row', limit: 5 });
    expectValid(next);
  });

  it('type と id は patch で変えられない', () => {
    const base = addWidget(EMPTY, 'text', null, COLS);
    const id = base.groups[0].widgets[0].id;
    const next = updateWidget(base, id, { type: 'link', id: 'hacked' });
    expect(next.groups[0].widgets[0].type).toBe('text');
    expect(next.groups[0].widgets[0].id).toBe(id);
  });
});

describe('fitGroupHeight', () => {
  it('グループの高さを中身の行数に合わせる', () => {
    const base = addWidget(EMPTY, 'content-list', null, COLS);
    const groupId = base.groups[0].id;
    const next = fitGroupHeight(base, groupId);
    expect(next.groups[0].layout.h).toBe(groupContentRows(base.groups[0]));
    expectValid(next);
  });

  it('ウィジェットが無くても 1 行分は残す（潰れると掴めなくなる）', () => {
    const base = addGroup(EMPTY, COLS);
    const next = fitGroupHeight(base, base.groups[0].id);
    expect(next.groups[0].layout.h).toBe(1);
  });
});
