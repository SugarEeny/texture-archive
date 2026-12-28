import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  subscribePeopleView,
  getPeopleViewMode,
  setPeopleViewMode,
  resetPeopleViewStoreForTest
} from './peopleViewStore';

beforeEach(() => {
  localStorage.clear();
  resetPeopleViewStoreForTest();
});

describe('peopleViewStore: 初期値', () => {
  it('保存済みの値が無い場合は既定でリスト表示', () => {
    expect(getPeopleViewMode()).toBe('list');
  });

  it('保存済みの値があれば、取得を待たずに同期で復元される', () => {
    localStorage.setItem('ta:people:viewMode', 'card');
    resetPeopleViewStoreForTest();

    expect(getPeopleViewMode()).toBe('card');
  });
});

describe('peopleViewStore: 更新と永続化', () => {
  it('更新すると即座に実効値へ反映され、購読者へ通知される', () => {
    const listener = vi.fn();
    subscribePeopleView(listener);

    setPeopleViewMode('card');

    expect(getPeopleViewMode()).toBe('card');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('更新のたびに localStorage へ即座に保存される', () => {
    setPeopleViewMode('card');
    expect(localStorage.getItem('ta:people:viewMode')).toBe('card');
  });

  it('同じ値での更新は emit も保存もしない', () => {
    const listener = vi.fn();
    subscribePeopleView(listener);

    setPeopleViewMode('list');

    expect(listener).not.toHaveBeenCalled();
    expect(localStorage.getItem('ta:people:viewMode')).toBeNull();
  });

  it('リロード後（resetPeopleViewStoreForTest 相当）も直前の更新が復元される', () => {
    setPeopleViewMode('card');

    resetPeopleViewStoreForTest();
    expect(getPeopleViewMode()).toBe('card');
  });
});

describe('peopleViewStore: 壊れた/未知の localStorage 値', () => {
  it('未知の値は無視して既定のリスト表示を使う', () => {
    localStorage.setItem('ta:people:viewMode', 'grid');
    resetPeopleViewStoreForTest();

    expect(getPeopleViewMode()).toBe('list');
  });
});
