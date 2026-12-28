import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  subscribeEntityPickerView,
  getEntityPickerViewMode,
  setEntityPickerViewMode,
  resetEntityPickerViewStoreForTest
} from './entityPickerViewStore';
import {
  subscribePeopleView,
  getPeopleViewMode,
  setPeopleViewMode,
  resetPeopleViewStoreForTest
} from './peopleViewStore';

beforeEach(() => {
  localStorage.clear();
  resetEntityPickerViewStoreForTest();
  resetPeopleViewStoreForTest();
});

describe('entityPickerViewStore: 初期値', () => {
  it('保存済みの値が無い場合は既定でカード表示（一覧ページの list とは違う）', () => {
    expect(getEntityPickerViewMode()).toBe('card');
  });

  it('保存済みの値があれば、取得を待たずに同期で復元される', () => {
    localStorage.setItem('ta:peoplePicker:viewMode', 'compact');
    resetEntityPickerViewStoreForTest();

    expect(getEntityPickerViewMode()).toBe('compact');
  });
});

describe('entityPickerViewStore: 更新と永続化', () => {
  it('更新すると即座に実効値へ反映され、購読者へ通知される', () => {
    const listener = vi.fn();
    subscribeEntityPickerView(listener);

    setEntityPickerViewMode('compact');

    expect(getEntityPickerViewMode()).toBe('compact');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('更新のたびに専用キーへ即座に保存される', () => {
    setEntityPickerViewMode('compact');
    expect(localStorage.getItem('ta:peoplePicker:viewMode')).toBe('compact');
  });

  it('同じ値での更新は emit も保存もしない', () => {
    const listener = vi.fn();
    subscribeEntityPickerView(listener);

    setEntityPickerViewMode('card');

    expect(listener).not.toHaveBeenCalled();
    expect(localStorage.getItem('ta:peoplePicker:viewMode')).toBeNull();
  });

  it('リロード後（resetEntityPickerViewStoreForTest 相当）も直前の更新が復元される', () => {
    setEntityPickerViewMode('compact');

    resetEntityPickerViewStoreForTest();
    expect(getEntityPickerViewMode()).toBe('compact');
  });
});

describe('entityPickerViewStore: 購読の解除', () => {
  it('unsubscribe 後のコールバックは呼ばれない', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeEntityPickerView(listener);

    unsubscribe();
    setEntityPickerViewMode('compact');

    expect(listener).not.toHaveBeenCalled();
  });

  it('resetEntityPickerViewStoreForTest は購読者も初期化する', () => {
    const listener = vi.fn();
    subscribeEntityPickerView(listener);

    resetEntityPickerViewStoreForTest();
    setEntityPickerViewMode('compact');

    expect(listener).not.toHaveBeenCalled();
    expect(getEntityPickerViewMode()).toBe('compact');
  });
});

describe('entityPickerViewStore: 壊れた/未知の localStorage 値', () => {
  it('未知の値は無視して既定のカード表示を使う', () => {
    localStorage.setItem('ta:peoplePicker:viewMode', 'grid');
    resetEntityPickerViewStoreForTest();

    expect(getEntityPickerViewMode()).toBe('card');
  });

  it('一覧ページ用の list が保存されていても既定のカード表示へフォールバックする', () => {
    localStorage.setItem('ta:peoplePicker:viewMode', 'list');
    resetEntityPickerViewStoreForTest();

    expect(getEntityPickerViewMode()).toBe('card');
  });
});

describe('entityPickerViewStore: 一覧ページ用ストアからの独立', () => {
  it('モーダル側を変えても一覧ページ側のキーと値は変わらない', () => {
    setEntityPickerViewMode('compact');

    expect(localStorage.getItem('ta:people:viewMode')).toBeNull();
    expect(getPeopleViewMode()).toBe('list');
  });

  it('一覧ページ側を変えてもモーダル側のキーと値は変わらない', () => {
    setPeopleViewMode('card');

    expect(localStorage.getItem('ta:peoplePicker:viewMode')).toBeNull();
    expect(getEntityPickerViewMode()).toBe('card');
    resetEntityPickerViewStoreForTest();
    expect(getEntityPickerViewMode()).toBe('card');
  });

  it('一覧ページ側の購読者はモーダル側の更新で呼ばれない', () => {
    const pickerListener = vi.fn();
    const peopleListener = vi.fn();
    subscribeEntityPickerView(pickerListener);
    const unsubscribePeople = subscribePeopleView(peopleListener);

    setEntityPickerViewMode('compact');

    expect(pickerListener).toHaveBeenCalledTimes(1);
    expect(peopleListener).not.toHaveBeenCalled();
    unsubscribePeople();
  });
});
