import { describe, it, expect } from 'vitest';
import { isContentsTabActive, isFavoritesTabActive, isSettingsTabActive } from './bottomNavActive';

describe('isContentsTabActive', () => {
  it('すべての作品一覧で点灯する', () => {
    expect(isContentsTabActive('/contents', '')).toBe(true);
  });

  it('マイリストの行から開いているときは譲る（お気に入りタブ側が現在地）', () => {
    expect(isContentsTabActive('/contents', '?list=3&from=list')).toBe(false);
  });

  it('一覧でリスト絞り込みをかけただけなら点灯したまま', () => {
    expect(isContentsTabActive('/contents', '?list=3')).toBe(true);
  });

  it('カスタムビューを開いていても点灯する', () => {
    expect(isContentsTabActive('/contents', '?view=2')).toBe(true);
  });

  it('作品詳細・ゴミ箱も配下として点灯する', () => {
    expect(isContentsTabActive('/contents/12', '')).toBe(true);
    expect(isContentsTabActive('/trash', '')).toBe(true);
  });

  it('マイリスト経由で開いた作品詳細では譲る（お気に入りタブ側が現在地）', () => {
    expect(isContentsTabActive('/contents/12', '?list=3&from=list')).toBe(false);
  });

  it('作品追加ページは別セクションなので点灯しない', () => {
    expect(isContentsTabActive('/contents/add/purchase', '')).toBe(false);
  });

  it('無関係なページでは点灯しない', () => {
    expect(isContentsTabActive('/settings', '')).toBe(false);
    expect(isContentsTabActive('/creators', '')).toBe(false);
  });
});

describe('isFavoritesTabActive', () => {
  it('お気に入りリストの行から開いているとき点灯する', () => {
    expect(isFavoritesTabActive('/contents', '?list=5&from=list', 5)).toBe(true);
  });

  it('別のマイリストを開いているときは点灯しない', () => {
    expect(isFavoritesTabActive('/contents', '?list=7&from=list', 5)).toBe(false);
  });

  it('絞り込みドロワーで同じリストを選んだだけなら点灯しない（現在地はコンテンツ側）', () => {
    expect(isFavoritesTabActive('/contents', '?list=5', 5)).toBe(false);
  });

  it('お気に入り id が未解決なら点灯しない', () => {
    expect(isFavoritesTabActive('/contents', '?list=5&from=list', null)).toBe(false);
  });

  // 詳細ページはマーカーを引き継ぐので、お気に入り経由で開いた作品は配下として点灯し続ける
  // （「作品」タブが `/contents/12` で点灯するのと同じ扱い）
  it('お気に入り経由で開いた作品詳細では点灯したまま', () => {
    expect(isFavoritesTabActive('/contents/5', '?list=5&from=list', 5)).toBe(true);
  });

  it('マーカーを持たないページでは点灯しない', () => {
    expect(isFavoritesTabActive('/contents/5', '', 5)).toBe(false);
    expect(isFavoritesTabActive('/settings', '', 5)).toBe(false);
  });
});

describe('isSettingsTabActive', () => {
  it('設定ページで点灯する', () => {
    expect(isSettingsTabActive('/settings')).toBe(true);
  });

  // サイドバーの「管理」セクションはユーザー管理も含むが、タブが開くのは /settings だけ
  it('ユーザー管理では点灯しない', () => {
    expect(isSettingsTabActive('/admin/users')).toBe(false);
  });
});
