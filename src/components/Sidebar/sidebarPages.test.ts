import { describe, it, expect } from 'vitest';
import { SECTION_PAGES, isPageActive, resolveNavLocation, visiblePages } from './sidebarPages';
import { SIDEBAR_SECTIONS } from './sidebarSections';

const resolve = (pathname: string, search = '') => resolveNavLocation(pathname, search);

describe('SECTION_PAGES の定義', () => {
  it('静的セクション 5 つだけが配下ページを持ち、件数と順序がサイドバーと同じ', () => {
    expect(Object.keys(SECTION_PAGES).sort()).toEqual([
      'add',
      'admin',
      'catalog',
      'inbox',
      'master'
    ]);
    expect(SECTION_PAGES.inbox?.map((p) => p.label)).toEqual([
      '作品',
      'クリエイター',
      'パブリッシャー',
      'タグ',
      'フォルダインポート'
    ]);
    expect(SECTION_PAGES.inbox?.map((p) => p.to)).toEqual([
      '/inbox',
      '/inbox/creators',
      '/inbox/publishers',
      '/inbox/tags',
      '/inbox/folders'
    ]);
    expect(SECTION_PAGES.catalog?.map((p) => p.label)).toEqual([
      'クリエイター',
      'パブリッシャー',
      'シリーズ',
      'タグ'
    ]);
    expect(SECTION_PAGES.add).toHaveLength(3);
    expect(SECTION_PAGES.add?.map((p) => p.to)).toEqual([
      '/contents/add/purchase',
      '/contents/add/subscription',
      '/contents/add/social-media'
    ]);
    expect(SECTION_PAGES.master).toHaveLength(11);
    expect(SECTION_PAGES.admin?.map((p) => p.label)).toEqual([
      'ユーザー管理',
      'バックアップ',
      '重複整理',
      'ストレージ',
      '統計',
      '一括処理',
      'アップロードタスク',
      '設定'
    ]);
  });
});

describe('ページ定義とセクションの整合', () => {
  it('静的セクションの全ページが自分のセクションの matches に一致する', () => {
    for (const [id, pages] of Object.entries(SECTION_PAGES)) {
      for (const page of pages ?? []) {
        const section = SIDEBAR_SECTIONS[id as keyof typeof SIDEBAR_SECTIONS];
        expect(section.matches(page.to, ''), `${id}: ${page.to}`).toBe(true);
      }
    }
  });
  it('/admin/duplicates は 管理 › 重複整理', () => {
    const r = resolve('/admin/duplicates');
    expect(r?.section.id).toBe('admin');
    expect(r?.page?.label).toBe('重複整理');
  });
});

describe('isPageActive', () => {
  const exact = {
    label: 'a',
    icon: SECTION_PAGES.catalog![0].icon,
    to: '/x',
    match: 'exact' as const
  };
  const prefix = { ...exact, match: 'prefix' as const };
  it('exact は完全一致のみ', () => {
    expect(isPageActive(exact, '/x')).toBe(true);
    expect(isPageActive(exact, '/x/1')).toBe(false);
  });
  it('prefix は区切りまで見る', () => {
    expect(isPageActive(prefix, '/x')).toBe(true);
    expect(isPageActive(prefix, '/x/1')).toBe(true);
    expect(isPageActive(prefix, '/xy')).toBe(false);
  });
});

describe('visiblePages', () => {
  it('一般ユーザーには adminOnly を出さない', () => {
    const labels = visiblePages(SECTION_PAGES.admin!, false).map((p) => p.label);
    expect(labels).toEqual(['ストレージ', '統計', '設定']);
  });
  it('admin には全て出す', () => {
    expect(visiblePages(SECTION_PAGES.admin!, true)).toHaveLength(8);
  });
  it('add / master は一般ユーザーには空', () => {
    expect(visiblePages(SECTION_PAGES.add!, false)).toEqual([]);
    expect(visiblePages(SECTION_PAGES.inbox!, false)).toEqual([]);
    expect(visiblePages(SECTION_PAGES.master!, false)).toEqual([]);
  });
});

describe('resolveNavLocation', () => {
  it('カタログの詳細ページは prefix で一覧のページに解決する', () => {
    const r = resolve('/creators/1');
    expect(r?.section.id).toBe('catalog');
    expect(r?.page?.label).toBe('クリエイター');
    expect(r?.pages).toHaveLength(4);
  });
  it('/tags/3 はカタログのタグ、/master/tags はマスタのタグ', () => {
    const a = resolve('/tags/3');
    expect(a?.section.id).toBe('catalog');
    expect(a?.page?.to).toBe('/tags');
    const b = resolve('/master/tags');
    expect(b?.section.id).toBe('master');
    expect(b?.page?.to).toBe('/master/tags');
    expect(b?.page?.label).toBe('タグ');
  });
  it('/master/tag-categories は /master/tags に吸われない', () => {
    expect(resolve('/master/tag-categories')?.page?.label).toBe('タグカテゴリー');
  });
  it('/inbox/creators は 取り込み › クリエイター（作品に吸われない）', () => {
    const r = resolve('/inbox/creators');
    expect(r?.section.id).toBe('inbox');
    expect(r?.page?.label).toBe('クリエイター');
  });
  it('/inbox/publishers は 取り込み › パブリッシャー（作品に吸われない）', () => {
    const r = resolve('/inbox/publishers');
    expect(r?.section.id).toBe('inbox');
    expect(r?.page?.label).toBe('パブリッシャー');
  });
  it('/inbox/apply は 取り込み › 作品', () => {
    const r = resolve('/inbox/apply');
    expect(r?.section.id).toBe('inbox');
    expect(r?.page?.label).toBe('作品');
  });
  it('追加ページは exact', () => {
    expect(resolve('/contents/add/subscription')?.page?.label).toBe('サブスクリプション');
  });
  it('管理: /settings?category=x は設定', () => {
    const r = resolve('/settings', '?category=x');
    expect(r?.section.id).toBe('admin');
    expect(r?.page?.label).toBe('設定');
    expect(r?.section.shortLabel).toBe('管理');
  });
  it('管理: ストレージ / 統計 / 一括処理', () => {
    expect(resolve('/storage')?.page?.label).toBe('ストレージ');
    expect(resolve('/stats')?.page?.label).toBe('統計');
    expect(resolve('/admin/bulk-tasks')?.page?.label).toBe('一括処理');
  });
  it('/uploads は 管理 › アップロードタスク', () => {
    const r = resolve('/uploads');
    expect(r?.section.id).toBe('admin');
    expect(r?.page?.label).toBe('アップロードタスク');
  });
  it('動的セクションは page=null / pages=[]', () => {
    for (const [path, search, id] of [
      ['/dashboard/1', '', 'dashboard'],
      ['/contents/1', '', 'contents'],
      ['/contents', '?list=1&from=list', 'lists'],
      ['/contents/1', '?list=1&from=list', 'lists'],
      ['/playlists/1', '', 'playlists'],
      ['/bookmark-lists/1', '', 'bookmarkLists']
    ] as const) {
      const r = resolve(path, search);
      expect(r?.section.id).toBe(id);
      expect(r?.page).toBeNull();
      expect(r?.pages).toEqual([]);
    }
  });
  it('shortLabel', () => {
    expect(resolve('/dashboard')?.section.shortLabel).toBe('ダッシュボード');
    expect(resolve('/creators')?.section.shortLabel).toBe('カタログ');
    expect(resolve('/inbox')?.section.shortLabel).toBe('取り込み');
    expect(resolve('/contents/add/purchase')?.section.shortLabel).toBe('追加');
    expect(resolve('/master/tags')?.section.shortLabel).toBe('マスタ');
    expect(SIDEBAR_SECTIONS.contents.shortLabel).toBe('作品');
    expect(SIDEBAR_SECTIONS.lists.shortLabel).toBe('マイリスト');
    expect(SIDEBAR_SECTIONS.playlists.shortLabel).toBe('プレイリスト');
    expect(SIDEBAR_SECTIONS.bookmarkLists.shortLabel).toBe('ブックマーク');
  });
  it('未知のパスは null', () => {
    expect(resolve('/nowhere')).toBeNull();
  });
});
