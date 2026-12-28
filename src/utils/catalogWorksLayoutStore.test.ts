import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  subscribeCatalogWorksLayout,
  getCatalogWorksLayout,
  setCatalogWorksLayout,
  resetCatalogWorksLayoutStoreForTest
} from './catalogWorksLayoutStore';
import { getContentsView } from './contentsViewStore';

beforeEach(() => {
  localStorage.clear();
  resetCatalogWorksLayoutStoreForTest();
});

describe('catalogWorksLayoutStore: 初期値', () => {
  it('保存済みの値が無い場合は既定でカード表示', () => {
    expect(getCatalogWorksLayout()).toBe('card');
  });

  it('保存済みの値があれば、取得を待たずに同期で復元される', () => {
    localStorage.setItem('ta:catalog:worksLayout', 'gallery');
    resetCatalogWorksLayoutStoreForTest();

    expect(getCatalogWorksLayout()).toBe('gallery');
  });

  it('未知の値は無視して既定のカード表示を使う', () => {
    localStorage.setItem('ta:catalog:worksLayout', 'list');
    resetCatalogWorksLayoutStoreForTest();

    expect(getCatalogWorksLayout()).toBe('card');
  });
});

describe('catalogWorksLayoutStore: 更新と永続化', () => {
  it('更新すると即座に実効値へ反映され、購読者へ通知される', () => {
    const listener = vi.fn();
    subscribeCatalogWorksLayout(listener);

    setCatalogWorksLayout('gallery');

    expect(getCatalogWorksLayout()).toBe('gallery');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('ta:catalog:worksLayout')).toBe('gallery');
  });

  it('同じ値での更新は emit も保存もしない', () => {
    const listener = vi.fn();
    subscribeCatalogWorksLayout(listener);

    setCatalogWorksLayout('card');

    expect(listener).not.toHaveBeenCalled();
    expect(localStorage.getItem('ta:catalog:worksLayout')).toBeNull();
  });

  it('購読を解除すると以後は通知されない', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeCatalogWorksLayout(listener);
    unsubscribe();

    setCatalogWorksLayout('gallery');

    expect(listener).not.toHaveBeenCalled();
  });

  it('作品一覧（/contents）の表示形式には波及しない', () => {
    const before = getContentsView();
    setCatalogWorksLayout('gallery');

    expect(getContentsView()).toBe(before);
  });
});
