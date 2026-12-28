import { describe, it, expect } from 'vitest';
import { Image, LayoutList, Link2, Type } from 'lucide-react';
import { WIDGET_TYPES, dashboardBodySchema } from '../../server/helpers/dashboard/schema';
import { addGroup, addWidget, findNodeOrder, updateWidget } from './dashboardFactory';
import {
  WIDGET_TYPE_ICON,
  WIDGET_TYPE_LABEL,
  buildLayerTree,
  moveLayerNode,
  widgetSummary
} from './dashboardLayers';
import type {
  DashboardBody,
  DashboardGroup,
  DashboardWidget,
  DashboardWidgetType
} from '../types/dashboard';

const COLS = 24;
const EMPTY: DashboardBody = { groups: [] };

/** 種別ごとの既定ウィジェットを作り、設定だけ差し替えて取り出す */
const widgetOf = (type: DashboardWidgetType, patch: Partial<DashboardWidget> = {}) => {
  const base = addWidget(EMPTY, type, null, COLS);
  const id = base.groups[0].widgets[0].id;
  return updateWidget(base, id, patch).groups[0].widgets[0];
};

const linkItem = (label: string, href: string) => ({ id: label, icon: 'home', label, href });

/** 見出し付きグループを名前の順に積む。配列順 = 重なり順（後ろほど手前） */
const groupsNamed = (...titles: string[]): DashboardBody =>
  titles.reduce((body, title) => addGroup(body, COLS, title), EMPTY);

/** [見出し, ウィジェット数] の順にグループを積む。件数がグループごとに違う状況を作るため */
const bodyWithFilledGroups = (...specs: [string, number][]): DashboardBody =>
  specs.reduce((body, [title, count]) => {
    const added = addGroup(body, COLS, title);
    const groupId = added.groups[added.groups.length - 1].id;
    return Array.from({ length: count }).reduce<DashboardBody>(
      (acc) => addWidget(acc, 'text', groupId, COLS),
      added
    );
  }, EMPTY);

describe('WIDGET_TYPE_LABEL', () => {
  // 種別を足したときにラベルの追加漏れをここで落とすため、スキーマ側の一覧を回す
  it('ウィジェット4種すべてに日本語名がある', () => {
    expect(WIDGET_TYPES).toHaveLength(4);
    for (const type of WIDGET_TYPES) {
      expect(WIDGET_TYPE_LABEL[type], type).toBeTruthy();
    }
  });

  it('SelectionPanel が出していた名前をそのまま引き継ぐ', () => {
    expect(WIDGET_TYPE_LABEL).toEqual({
      'content-list': '作品リスト',
      'content-single': '単体作品',
      text: 'テキスト',
      link: 'クイックリンク'
    });
  });
});

describe('WIDGET_TYPE_ICON', () => {
  it('ウィジェット4種すべてにアイコンがある', () => {
    for (const type of WIDGET_TYPES) {
      expect(WIDGET_TYPE_ICON[type], type).toBeTruthy();
    }
  });

  // AddPanel とレイヤーパネルで絵が食い違わないよう、AddPanel の現行と同一にする
  it('AddPanel が出していたアイコンをそのまま引き継ぐ', () => {
    expect(WIDGET_TYPE_ICON).toEqual({
      'content-list': LayoutList,
      'content-single': Image,
      text: Type,
      link: Link2
    });
  });
});

describe('buildLayerTree', () => {
  it('グループは配列の逆順で並ぶ（一覧の上が最前面）', () => {
    const body = groupsNamed('奥', '中', '手前');
    expect(buildLayerTree(body).map((g) => g.label)).toEqual(['手前', '中', '奥']);
  });

  it('ウィジェットも逆順で並ぶ（グループと同じ「上が最前面」の見え方に揃える）', () => {
    const base = addGroup(EMPTY, COLS, 'まとめ');
    const groupId = base.groups[0].id;
    const body = addWidget(addWidget(base, 'text', groupId, COLS), 'link', groupId, COLS);
    const [group] = buildLayerTree(body);
    expect(group.widgets.map((w) => w.type)).toEqual(['link', 'text']);
    expect(group.widgets.map((w) => w.label)).toEqual(['クイックリンク', 'テキスト']);
    expect(group.widgets.map((w) => w.id)).toEqual(
      body.groups[0].widgets.map((w) => w.id).reverse()
    );
  });

  // 透明グループを畳むと、キャンバス上の箱と一覧の行数が食い違って選択が追えなくなる
  it('見出し無しのグループも1行として残す', () => {
    const body = addWidget(EMPTY, 'text', null, COLS);
    const [group] = buildLayerTree(body);
    expect(group.id).toBe(body.groups[0].id);
    expect(group.isImplicit).toBe(true);
    expect(group.label).toBe('グループ');
  });

  it('見出しが空文字のグループも見出し無しとして扱う', () => {
    const base = addGroup(EMPTY, COLS, 'あとで消す見出し');
    const blank: DashboardGroup = { ...base.groups[0], title: '' };
    const [group] = buildLayerTree({ groups: [blank] });
    expect(group.isImplicit).toBe(true);
    expect(group.label).toBe('グループ');
  });

  it('見出し付きのグループは isImplicit=false で見出しをそのまま出す', () => {
    const [group] = buildLayerTree(groupsNamed('お気に入り'));
    expect(group.isImplicit).toBe(false);
    expect(group.label).toBe('お気に入り');
  });

  it('ウィジェット0件のグループも残す（空の入れ物にドロップできる必要がある）', () => {
    const tree = buildLayerTree(groupsNamed('から'));
    expect(tree).toHaveLength(1);
    expect(tree[0].widgets).toEqual([]);
  });

  it('引数の body を破壊しない', () => {
    const base = addWidget(EMPTY, 'text', null, COLS);
    const body = addWidget(base, 'link', base.groups[0].id, COLS);
    const before = JSON.stringify(body);
    buildLayerTree(body);
    expect(JSON.stringify(body)).toBe(before);
  });

  describe('端の判定（atFront / atBack）', () => {
    /** 端の見え方は一覧の並びそのものなので、[先頭が atFront, 末尾が atBack] の形で読む */
    const edges = (nodes: { atFront: boolean; atBack: boolean }[]) =>
      nodes.map((n) => [n.atFront, n.atBack]);

    it('一覧の先頭が atFront・末尾が atBack になる', () => {
      expect(edges(buildLayerTree(groupsNamed('奥', '中', '手前')))).toEqual([
        [true, false],
        [false, false],
        [false, true]
      ]);
    });

    it('1つしか無いグループは前後どちらの端でもある（↑↓ とも動かす先が無い）', () => {
      expect(edges(buildLayerTree(groupsNamed('ひとつ')))).toEqual([[true, true]]);
    });

    it('ウィジェットの端はグループ内だけで数える（他グループの件数に影響されない）', () => {
      const body = bodyWithFilledGroups(['多い', 3], ['ひとつだけ', 1]);
      const [single, many] = buildLayerTree(body);
      expect(edges(many.widgets)).toEqual([
        [true, false],
        [false, false],
        [false, true]
      ]);
      expect(edges(single.widgets)).toEqual([[true, true]]);
    });

    // 置き換え前は UI 側が行ごとに findNodeOrder（配列順・0 が最背面）で同じ判定をしていた。
    // 走査を消しても答えが変わっていないことを、旧実装を参照実装として全ノードで固定する
    it('旧実装（findNodeOrder の配列順）と同じ答えになる', () => {
      const body = bodyWithFilledGroups(['奥', 2], ['中', 1], ['手前', 3]);
      const byOrder = (id: string) => {
        const order = findNodeOrder(body, id)!;
        return { atFront: order.index >= order.total - 1, atBack: order.index <= 0 };
      };
      for (const group of buildLayerTree(body)) {
        expect(byOrder(group.id), group.label).toEqual({
          atFront: group.atFront,
          atBack: group.atBack
        });
        for (const widget of group.widgets) {
          expect(byOrder(widget.id), `${group.label}/${widget.id}`).toEqual({
            atFront: widget.atFront,
            atBack: widget.atBack
          });
        }
      }
    });
  });
});

describe('widgetSummary', () => {
  it('テキストは本文の先頭を出す', () => {
    expect(widgetSummary(widgetOf('text', { text: 'ようこそ' }))).toBe('ようこそ');
  });

  it('長い本文は20文字で打ち切る（行の高さを一定に保つため）', () => {
    const summary = widgetSummary(widgetOf('text', { text: 'あ'.repeat(30) }));
    expect(summary).toBe(`${'あ'.repeat(20)}…`);
  });

  it('ちょうど20文字なら打ち切らない', () => {
    expect(widgetSummary(widgetOf('text', { text: 'あ'.repeat(20) }))).toBe('あ'.repeat(20));
  });

  // 改行をそのまま出すと1行の行に2行目が食い込んで一覧が崩れる
  it('本文の改行は空白に潰す', () => {
    expect(widgetSummary(widgetOf('text', { text: 'ようこそ\nダッシュボードへ' }))).toBe(
      'ようこそ ダッシュボードへ'
    );
  });

  it('本文が空 / 空白だけなら空文字', () => {
    expect(widgetSummary(widgetOf('text'))).toBe('');
    expect(widgetSummary(widgetOf('text', { text: ' \n ' }))).toBe('');
  });

  it('クイックリンクは先頭項目のラベルと残り件数を出す', () => {
    const items = [
      linkItem('ホーム', '/'),
      linkItem('作品', '/contents'),
      linkItem('設定', '/settings')
    ];
    expect(widgetSummary(widgetOf('link', { items }))).toBe('ホーム 他2件');
  });

  it('クイックリンクが1件なら件数を出さない', () => {
    expect(widgetSummary(widgetOf('link', { items: [linkItem('ホーム', '/')] }))).toBe('ホーム');
  });

  it('クイックリンクが0件なら空文字', () => {
    expect(widgetSummary(widgetOf('link'))).toBe('');
  });

  it('単体作品は固定 / スライドショーの別を出す', () => {
    expect(widgetSummary(widgetOf('content-single', { mode: 'fixed' }))).toBe('固定');
    expect(widgetSummary(widgetOf('content-single', { mode: 'slideshow' }))).toBe('スライドショー');
  });

  it('作品リストは表示形式を出す', () => {
    expect(widgetSummary(widgetOf('content-list', { display: 'card' }))).toBe('カード');
    expect(widgetSummary(widgetOf('content-list', { display: 'tile' }))).toBe('タイル');
    expect(widgetSummary(widgetOf('content-list', { display: 'row' }))).toBe('リスト');
  });

  it('buildLayerTree の summary は widgetSummary と一致する', () => {
    const base = addWidget(EMPTY, 'text', null, COLS);
    const id = base.groups[0].widgets[0].id;
    const body = updateWidget(base, id, { text: 'メモ' });
    expect(buildLayerTree(body)[0].widgets[0].summary).toBe('メモ');
  });
});

describe('moveLayerNode', () => {
  /** 3つのウィジェットを持つ見出し付きグループ。並べ替えはこの中だけで起きる */
  const groupWithWidgets = (body: DashboardBody, title: string, count: number): DashboardBody => {
    const added = addGroup(body, COLS, title);
    const groupId = added.groups[added.groups.length - 1].id;
    return Array.from({ length: count }).reduce<DashboardBody>(
      (acc) => addWidget(acc, 'text', groupId, COLS),
      added
    );
  };
  const groupIdOf = (body: DashboardBody, title: string) =>
    body.groups.find((g) => g.title === title)!.id;
  const titles = (body: DashboardBody) => body.groups.map((g) => g.title);
  const widgetIds = (body: DashboardBody, index: number) =>
    body.groups[index].widgets.map((w) => w.id);

  it('グループ同士なら active を over の位置へ差し込む', () => {
    const base = groupsNamed('奥', '中', '手前');
    expect(titles(moveLayerNode(base, groupIdOf(base, '奥'), groupIdOf(base, '手前')))).toEqual([
      '中',
      '手前',
      '奥'
    ]);
    expect(titles(moveLayerNode(base, groupIdOf(base, '手前'), groupIdOf(base, '奥')))).toEqual([
      '手前',
      '奥',
      '中'
    ]);
  });

  // 逆順表示でも「掴んだ行が離した行の場所に入る」= 一覧上の見え方が素直になることを担保する
  it('一覧の並びで見ても、掴んだ行が離した行の位置に入る', () => {
    const base = groupsNamed('奥', '中', '手前');
    const labels = (body: DashboardBody) => buildLayerTree(body).map((g) => g.label);
    expect(labels(base)).toEqual(['手前', '中', '奥']);

    // 一番下の行を一番上の行へ落とす → その行が最前面になり、他が1つずつ下がる
    const next = moveLayerNode(base, groupIdOf(base, '奥'), groupIdOf(base, '手前'));
    expect(labels(next)).toEqual(['奥', '手前', '中']);
  });

  // 逆順表示と「active を over の**現在位置**へ差し込む」は数学的に相殺される:
  // 表示への写像 i ↦ n-1-i は順序反転の全単射なので、表示空間で to=表示index(over) を使って
  // 配列空間へ戻すと n-1-(n-1-配列index(over)) = 配列index(over) に一致する。
  // つまり配列 index をそのまま移動先に使えばよいのだが、**1回でも反転を書き忘れると
  // 「上へドラッグしたのに下へ行く」という最悪の症状**になり、具体値のケースだけだと見逃す。
  // そこで「表示配列を splice して戻す」参照実装との等価性を全組み合わせで固定する。
  const movedViaDisplay = <T>(items: readonly T[], from: number, to: number): T[] => {
    const last = items.length - 1;
    const display = [...items].reverse();
    const [moved] = display.splice(last - from, 1);
    display.splice(last - to, 0, moved);
    return display.reverse();
  };

  it('グループ: 全ての (from, to) で「表示配列を splice して戻した結果」と一致する', () => {
    const base = groupsNamed('A', 'B', 'C', 'D');
    const ids = base.groups.map((g) => g.id);
    for (let from = 0; from < ids.length; from += 1) {
      for (let to = 0; to < ids.length; to += 1) {
        const next = moveLayerNode(base, ids[from], ids[to]);
        expect(titles(next), `from=${from} to=${to}`).toEqual(
          movedViaDisplay(titles(base), from, to)
        );
      }
    }
  });

  it('ウィジェット: 全ての (from, to) で「表示配列を splice して戻した結果」と一致する', () => {
    const base = groupWithWidgets(EMPTY, 'まとめ', 4);
    const ids = widgetIds(base, 0);
    for (let from = 0; from < ids.length; from += 1) {
      for (let to = 0; to < ids.length; to += 1) {
        const next = moveLayerNode(base, ids[from], ids[to]);
        expect(widgetIds(next, 0), `from=${from} to=${to}`).toEqual(movedViaDisplay(ids, from, to));
      }
    }
  });

  it('同じグループのウィジェット同士なら並べ替える', () => {
    const base = groupWithWidgets(EMPTY, 'まとめ', 3);
    const [a, b, c] = widgetIds(base, 0);
    expect(widgetIds(moveLayerNode(base, a, c), 0)).toEqual([b, c, a]);
    expect(widgetIds(moveLayerNode(base, c, a), 0)).toEqual([c, a, b]);
  });

  it('隣り合う相手へ落とすと入れ替わる', () => {
    const base = groupWithWidgets(EMPTY, 'まとめ', 3);
    const [a, b, c] = widgetIds(base, 0);
    expect(widgetIds(moveLayerNode(base, a, b), 0)).toEqual([b, a, c]);
  });

  // 階層越えは受け付けない（グループの中へウィジェットを入れ替える操作は別の意味になる）
  it('グループとウィジェットをまたぐ移動は何もしない', () => {
    const base = groupWithWidgets(groupsNamed('ほか'), 'まとめ', 2);
    const groupId = groupIdOf(base, 'ほか');
    const widgetId = widgetIds(base, 1)[0];
    expect(moveLayerNode(base, widgetId, groupId)).toBe(base);
    expect(moveLayerNode(base, groupId, widgetId)).toBe(base);
  });

  it('別グループのウィジェット同士は何もしない', () => {
    const base = groupWithWidgets(groupWithWidgets(EMPTY, 'A', 2), 'B', 2);
    expect(moveLayerNode(base, widgetIds(base, 0)[0], widgetIds(base, 1)[0])).toBe(base);
  });

  it('同じ ID 同士は何もしない', () => {
    const base = groupWithWidgets(groupsNamed('ほか'), 'まとめ', 2);
    const groupId = groupIdOf(base, 'ほか');
    expect(moveLayerNode(base, groupId, groupId)).toBe(base);
    const widgetId = widgetIds(base, 1)[0];
    expect(moveLayerNode(base, widgetId, widgetId)).toBe(base);
  });

  it('存在しない ID は何もしない', () => {
    const base = groupsNamed('奥', '手前');
    expect(moveLayerNode(base, 'missing', groupIdOf(base, '奥'))).toBe(base);
    expect(moveLayerNode(base, groupIdOf(base, '奥'), 'missing')).toBe(base);
    expect(moveLayerNode(base, 'missing', 'other')).toBe(base);
  });

  it('引数の body を破壊しない', () => {
    const base = groupWithWidgets(groupsNamed('奥', '手前'), 'まとめ', 3);
    const before = JSON.stringify(base);
    moveLayerNode(base, groupIdOf(base, '奥'), groupIdOf(base, 'まとめ'));
    moveLayerNode(base, widgetIds(base, 2)[0], widgetIds(base, 2)[2]);
    expect(JSON.stringify(base)).toBe(before);
  });

  it('動かした後の body は dashboardBodySchema を通る（そのまま保存できる）', () => {
    const base = groupWithWidgets(groupsNamed('奥', '手前'), 'まとめ', 3);
    const moved = moveLayerNode(base, groupIdOf(base, '奥'), groupIdOf(base, 'まとめ'));
    const next = moveLayerNode(moved, widgetIds(moved, 2)[0], widgetIds(moved, 2)[2]);
    const result = dashboardBodySchema.safeParse(next);
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
    // parse 結果と一致する = 既定値の埋め漏れが無い（サーバーが後から足す差分が出ない）
    expect(dashboardBodySchema.parse(next)).toEqual(next);
  });
});
