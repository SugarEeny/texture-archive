import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ContentsViewSettings } from '../types/contentsView';
import {
  subscribeContentsView,
  getContentsView,
  updateContentsView,
  setContentsViewSource,
  resetContentsViewStoreForTest
} from './contentsViewStore';

const baseValue: ContentsViewSettings = {
  viewMode: 'card',
  mode: 'columns',
  columns: { sp: 1, tb: 2, pc: 3 },
  width: { basis: 'min', px: 280 },
  thumbnailFit: 'cover',
  thumbnailPosition: 'center',
  tile: {
    mode: 'columns',
    columns: { sp: 3, tb: 4, pc: 6 },
    width: { basis: 'min', px: 160 },
    gapPx: 8,
    radius: 'md',
    showTitle: true,
    showBadge: true
  }
};

beforeEach(() => {
  localStorage.clear();
  resetContentsViewStoreForTest();
});

describe('contentsViewStore: 初期値', () => {
  it('端末上書きが無い端末は出荷時デフォルトを返す', () => {
    expect(getContentsView()).toEqual(baseValue);
    expect(localStorage.getItem('ta:contents:view')).toBeNull();
  });

  it('端末上書きが保存済みなら、取得を待たずに同期で復元される', () => {
    localStorage.setItem(
      'ta:contents:view',
      JSON.stringify({ ...baseValue, columns: { sp: 1, tb: 2, pc: 7 } })
    );
    resetContentsViewStoreForTest();

    expect(getContentsView().columns.pc).toBe(7);
  });
});

describe('contentsViewStore: 即時反映と永続化', () => {
  it('更新すると即座に実効値へ反映され、購読者へ通知される', () => {
    const listener = vi.fn();
    subscribeContentsView(listener);

    updateContentsView({ columns: { sp: 1, tb: 2, pc: 5 } });

    expect(getContentsView().columns.pc).toBe(5);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('更新のたびに localStorage へ即座に保存される（保存ボタンを介さない）', () => {
    updateContentsView({ columns: { sp: 1, tb: 2, pc: 5 } });

    expect(JSON.parse(localStorage.getItem('ta:contents:view') ?? 'null')).toEqual({
      ...baseValue,
      columns: { sp: 1, tb: 2, pc: 5 }
    });
  });

  it('中身が同じ値での更新は emit も保存もしない（無駄な再レンダー・書き込みを避ける）', () => {
    updateContentsView({ columns: { sp: 1, tb: 2, pc: 3 } });
    expect(localStorage.getItem('ta:contents:view')).toBeNull();

    const listener = vi.fn();
    subscribeContentsView(listener);
    updateContentsView({ mode: 'columns' });
    expect(listener).not.toHaveBeenCalled();
  });

  it('リロード後（resetContentsViewStoreForTest 相当）も直前の更新が復元される', () => {
    updateContentsView({ mode: 'width', width: { basis: 'max', px: 320 } });

    resetContentsViewStoreForTest();
    expect(getContentsView().mode).toBe('width');
    expect(getContentsView().width).toEqual({ basis: 'max', px: 320 });
  });

  it('viewMode の変更が永続化され、リロード後も復元される', () => {
    updateContentsView({ viewMode: 'tile' });

    resetContentsViewStoreForTest();
    expect(getContentsView().viewMode).toBe('tile');
  });

  it('thumbnailFit の変更が永続化され、リロード後も復元される', () => {
    updateContentsView({ thumbnailFit: 'contain' });

    resetContentsViewStoreForTest();
    expect(getContentsView().thumbnailFit).toBe('contain');
  });

  it('thumbnailPosition の変更が永続化され、リロード後も復元される', () => {
    updateContentsView({ thumbnailPosition: 'top' });

    resetContentsViewStoreForTest();
    expect(getContentsView().thumbnailPosition).toBe('top');
  });

  it('tile 設定の変更が永続化され、リロード後も復元される', () => {
    updateContentsView({
      viewMode: 'tile',
      tile: { ...baseValue.tile, gapPx: 16, radius: 'lg', showTitle: false }
    });

    resetContentsViewStoreForTest();
    expect(getContentsView().viewMode).toBe('tile');
    expect(getContentsView().tile).toEqual({
      ...baseValue.tile,
      gapPx: 16,
      radius: 'lg',
      showTitle: false
    });
  });
});

describe('contentsViewStore: カスタムビューを開いている間のソース切替', () => {
  const viewValue: ContentsViewSettings = {
    ...baseValue,
    viewMode: 'tile',
    thumbnailFit: 'contain'
  };

  it('ビューを開くと、その表示設定が実効値になる（localStorage は書き換えない）', () => {
    setContentsViewSource({ kind: 'view', value: viewValue });

    expect(getContentsView()).toEqual(viewValue);
    expect(localStorage.getItem('ta:contents:view')).toBeNull();
  });

  it('ビューを開いている間の変更は localStorage に漏れない（未保存差分として持つだけ）', () => {
    setContentsViewSource({ kind: 'view', value: viewValue });

    updateContentsView({ columns: { sp: 1, tb: 2, pc: 8 } });

    expect(getContentsView().columns.pc).toBe(8);
    expect(localStorage.getItem('ta:contents:view')).toBeNull();
  });

  it('ビューを抜けると端末ローカルの値へ戻る', () => {
    updateContentsView({ columns: { sp: 1, tb: 2, pc: 5 } });
    setContentsViewSource({ kind: 'view', value: viewValue });
    updateContentsView({ columns: { sp: 1, tb: 2, pc: 8 } });

    setContentsViewSource({ kind: 'local' });

    expect(getContentsView().columns.pc).toBe(5);
    expect(getContentsView().viewMode).toBe('card');
  });

  it('端末ローカルへ戻したあとの変更は再び localStorage へ保存される', () => {
    setContentsViewSource({ kind: 'view', value: viewValue });
    setContentsViewSource({ kind: 'local' });

    updateContentsView({ columns: { sp: 1, tb: 2, pc: 6 } });

    expect(JSON.parse(localStorage.getItem('ta:contents:view') ?? 'null').columns.pc).toBe(6);
  });

  it('ソースを切り替えると購読者へ通知される', () => {
    const listener = vi.fn();
    subscribeContentsView(listener);

    setContentsViewSource({ kind: 'view', value: viewValue });

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('同じ内容のビューへ切り替え直しても通知しない（無駄な再レンダーを避ける）', () => {
    setContentsViewSource({ kind: 'view', value: viewValue });
    const listener = vi.fn();
    subscribeContentsView(listener);

    setContentsViewSource({ kind: 'view', value: { ...viewValue } });

    expect(listener).not.toHaveBeenCalled();
  });
});

describe('contentsViewStore: 壊れた/旧形式の localStorage 値', () => {
  it.each([
    ['JSON として壊れている', 'not json'],
    [
      '未知のモード',
      '{"mode":"auto","columns":{"sp":1,"tb":2,"pc":3},"width":{"basis":"min","px":280}}'
    ],
    [
      '列数が範囲外',
      '{"mode":"columns","columns":{"sp":1,"tb":2,"pc":99},"width":{"basis":"min","px":280}}'
    ],
    [
      '幅が範囲外',
      '{"mode":"columns","columns":{"sp":1,"tb":2,"pc":3},"width":{"basis":"min","px":9}}'
    ],
    ['キー欠損', '{"mode":"columns"}'],
    [
      '未知の表示形式',
      '{"viewMode":"grid","mode":"columns","columns":{"sp":1,"tb":2,"pc":3},"width":{"basis":"min","px":280}}'
    ],
    [
      '未知のサムネイル表示方法',
      '{"viewMode":"card","thumbnailFit":"fill","mode":"columns","columns":{"sp":1,"tb":2,"pc":9},"width":{"basis":"min","px":280}}'
    ],
    [
      '未知の切り抜く位置',
      '{"viewMode":"card","thumbnailPosition":"bottom","mode":"columns","columns":{"sp":1,"tb":2,"pc":9},"width":{"basis":"min","px":280}}'
    ]
  ])('壊れた値（%s）は無視して出荷時デフォルトを使う', (_label, raw) => {
    localStorage.setItem('ta:contents:view', raw);
    resetContentsViewStoreForTest();

    expect(getContentsView()).toEqual(baseValue);
  });

  // viewMode は Phase 2 で追加されたキー。それ以前に保存された端末上書きには存在しないため、
  // 欠損時は card として読めることが後方互換の要件（他フィールドの範囲外値のような「壊れた値」とは扱わない）
  it('viewMode キーが無い旧形式の値も card として読める', () => {
    localStorage.setItem(
      'ta:contents:view',
      '{"mode":"columns","columns":{"sp":1,"tb":2,"pc":5},"width":{"basis":"min","px":280}}'
    );
    resetContentsViewStoreForTest();

    expect(getContentsView().viewMode).toBe('card');
    expect(getContentsView().columns.pc).toBe(5);
  });

  // thumbnailFit も同様に後から追加したキー。欠損時は cover として読めることが後方互換の要件
  it('thumbnailFit キーが無い旧形式の値も cover として読める', () => {
    localStorage.setItem(
      'ta:contents:view',
      '{"viewMode":"card","mode":"columns","columns":{"sp":1,"tb":2,"pc":5},"width":{"basis":"min","px":280}}'
    );
    resetContentsViewStoreForTest();

    expect(getContentsView().thumbnailFit).toBe('cover');
    expect(getContentsView().columns.pc).toBe(5);
  });

  // thumbnailPosition も後から追加したキー。それまでに保存した設定は中央のまま開く
  it('thumbnailPosition キーが無い旧形式の値も center として読める', () => {
    localStorage.setItem(
      'ta:contents:view',
      '{"viewMode":"card","thumbnailFit":"cover","mode":"columns","columns":{"sp":1,"tb":2,"pc":5},"width":{"basis":"min","px":280}}'
    );
    resetContentsViewStoreForTest();

    expect(getContentsView().thumbnailPosition).toBe('center');
    expect(getContentsView().columns.pc).toBe(5);
  });

  // tile も同様に後から追加したキー（タイル表示）。欠損時は出荷時既定の tile で読める
  it('tile キーが無い旧形式の値も出荷時既定の tile で読める', () => {
    localStorage.setItem(
      'ta:contents:view',
      '{"viewMode":"card","mode":"columns","columns":{"sp":1,"tb":2,"pc":5},"width":{"basis":"min","px":280},"thumbnailFit":"cover"}'
    );
    resetContentsViewStoreForTest();

    expect(getContentsView().tile).toEqual(baseValue.tile);
    expect(getContentsView().columns.pc).toBe(5);
  });

  it.each([
    [
      'tile.columns が範囲外',
      '{"mode":"columns","columns":{"sp":1,"tb":2,"pc":3},"width":{"basis":"min","px":280},"tile":{"mode":"columns","columns":{"sp":1,"tb":2,"pc":17},"width":{"basis":"min","px":160},"gapPx":8,"radius":"md","showTitle":true,"showBadge":true}}'
    ],
    [
      'tile.width.px が範囲外',
      '{"mode":"columns","columns":{"sp":1,"tb":2,"pc":3},"width":{"basis":"min","px":280},"tile":{"mode":"columns","columns":{"sp":3,"tb":4,"pc":6},"width":{"basis":"min","px":401},"gapPx":8,"radius":"md","showTitle":true,"showBadge":true}}'
    ],
    [
      'tile.gapPx が範囲外',
      '{"mode":"columns","columns":{"sp":1,"tb":2,"pc":3},"width":{"basis":"min","px":280},"tile":{"mode":"columns","columns":{"sp":3,"tb":4,"pc":6},"width":{"basis":"min","px":160},"gapPx":33,"radius":"md","showTitle":true,"showBadge":true}}'
    ],
    [
      'tile.radius が未知値',
      '{"mode":"columns","columns":{"sp":1,"tb":2,"pc":3},"width":{"basis":"min","px":280},"tile":{"mode":"columns","columns":{"sp":3,"tb":4,"pc":6},"width":{"basis":"min","px":160},"gapPx":8,"radius":"xl","showTitle":true,"showBadge":true}}'
    ],
    [
      'tile.showTitle が真偽値でない',
      '{"mode":"columns","columns":{"sp":1,"tb":2,"pc":3},"width":{"basis":"min","px":280},"tile":{"mode":"columns","columns":{"sp":3,"tb":4,"pc":6},"width":{"basis":"min","px":160},"gapPx":8,"radius":"md","showTitle":"yes","showBadge":true}}'
    ]
  ])('壊れた tile 設定（%s）は全体を棄却して出荷時デフォルトを使う', (_label, raw) => {
    localStorage.setItem('ta:contents:view', raw);
    resetContentsViewStoreForTest();

    expect(getContentsView()).toEqual(baseValue);
  });
});

describe('contentsViewStore: 旧形式からの移送', () => {
  // 「サーバー既定 / 端末上書き」の二択があった当時（保存ボタン方式）の `{ enabled, value }` 形式。
  // enabled の値に関わらず value を採用する（以後の編集はすべて端末ローカルになるため）
  it('旧 { enabled, value } 形式は value を新形式（フラット）として読み替える', () => {
    localStorage.setItem(
      'ta:contents:view',
      JSON.stringify({ enabled: true, value: { ...baseValue, columns: { sp: 1, tb: 2, pc: 9 } } })
    );
    resetContentsViewStoreForTest();

    expect(getContentsView().columns.pc).toBe(9);
  });

  it('旧 { enabled: false, value } 形式でも value を採用する（ON/OFF の区別は失われる）', () => {
    localStorage.setItem(
      'ta:contents:view',
      JSON.stringify({ enabled: false, value: { ...baseValue, columns: { sp: 1, tb: 2, pc: 9 } } })
    );
    resetContentsViewStoreForTest();

    expect(getContentsView().columns.pc).toBe(9);
  });

  // contentsGrid 時代の localStorage キー。新キー未設定の端末では 1 回だけ読み替えて移送する
  it('旧キー（ta:contents:cardGrid）が残っていれば新キーへ移送し、旧キーを削除する', () => {
    localStorage.setItem(
      'ta:contents:cardGrid',
      JSON.stringify({
        enabled: true,
        value: {
          mode: 'columns',
          columns: { sp: 1, tb: 2, pc: 7 },
          width: { basis: 'min', px: 280 }
        }
      })
    );
    resetContentsViewStoreForTest();

    expect(getContentsView().columns.pc).toBe(7);
    expect(localStorage.getItem('ta:contents:cardGrid')).toBeNull();
    // 移送時に viewMode / thumbnailFit / tile（いずれも後から追加、旧形式には無い）が
    // card / cover / 出荷時既定として明示的に書き戻される（新形式・フラットで保存）
    expect(JSON.parse(localStorage.getItem('ta:contents:view') ?? 'null')).toEqual({
      viewMode: 'card',
      mode: 'columns',
      columns: { sp: 1, tb: 2, pc: 7 },
      width: { basis: 'min', px: 280 },
      thumbnailFit: 'cover',
      thumbnailPosition: 'center',
      tile: baseValue.tile
    });
  });

  it('旧キーが壊れていても新キーへは何も書かず、旧キーだけ削除する', () => {
    localStorage.setItem('ta:contents:cardGrid', 'not json');
    resetContentsViewStoreForTest();

    expect(getContentsView()).toEqual(baseValue);
    expect(localStorage.getItem('ta:contents:cardGrid')).toBeNull();
    expect(localStorage.getItem('ta:contents:view')).toBeNull();
  });

  it('新旧どちらのキーもあれば新キーを優先し、旧キーには触れない', () => {
    localStorage.setItem(
      'ta:contents:view',
      JSON.stringify({ ...baseValue, columns: { sp: 1, tb: 2, pc: 9 } })
    );
    localStorage.setItem(
      'ta:contents:cardGrid',
      JSON.stringify({ enabled: true, value: { ...baseValue, columns: { sp: 1, tb: 2, pc: 5 } } })
    );
    resetContentsViewStoreForTest();

    expect(getContentsView().columns.pc).toBe(9);
    expect(localStorage.getItem('ta:contents:cardGrid')).not.toBeNull();
  });
});
