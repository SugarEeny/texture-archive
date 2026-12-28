import { describe, it, expect } from 'vitest';
import { isInboxPath, resolveSidebarSection } from './sidebarSections';

const resolveSidebarSectionLabel = (pathname: string, search: string) =>
  resolveSidebarSection(pathname, search)?.label ?? '';

describe('resolveSidebarSection', () => {
  it('カタログ配下はリンク名ではなくセクション名「カタログ」を返す', () => {
    expect(resolveSidebarSectionLabel('/creators', '')).toBe('カタログ');
    expect(resolveSidebarSectionLabel('/publishers', '')).toBe('カタログ');
    expect(resolveSidebarSectionLabel('/series', '')).toBe('カタログ');
  });

  it('カタログの個別ページも一覧と同じ「カタログ」', () => {
    expect(resolveSidebarSectionLabel('/creators/12', '')).toBe('カタログ');
    expect(resolveSidebarSectionLabel('/series/3', '')).toBe('カタログ');
  });

  it('/tags と /tags/:id はカタログ。/master/tags はマスターのまま（吸われない）', () => {
    expect(resolveSidebarSectionLabel('/tags', '')).toBe('カタログ');
    expect(resolveSidebarSectionLabel('/tags/5', '')).toBe('カタログ');
    expect(resolveSidebarSectionLabel('/master/tags', '')).toBe('マスターデータ管理');
  });

  it('管理セクションの7ページはすべて「管理」', () => {
    expect(resolveSidebarSectionLabel('/admin/users', '')).toBe('管理');
    expect(resolveSidebarSectionLabel('/admin/backup', '')).toBe('管理');
    expect(resolveSidebarSectionLabel('/admin/duplicates', '')).toBe('管理');
    expect(resolveSidebarSectionLabel('/admin/bulk-tasks', '')).toBe('管理');
    expect(resolveSidebarSectionLabel('/storage', '')).toBe('管理');
    expect(resolveSidebarSectionLabel('/stats', '')).toBe('管理');
    expect(resolveSidebarSectionLabel('/settings', '')).toBe('管理');
  });

  // 取り込みは /inbox・/inbox/creators の 2 画面（サイドバーから行き来）。
  // /inbox ちょうどだけを見ると、クリエイターへ移った途端にサイドバーの現在地とヘッダー名が消える。
  // 作品の追加とは別のセクション「取り込み」として独立している
  it('取り込みの画面（/inbox 配下）はすべて「取り込み」で、取り込みが現在地になる', () => {
    for (const p of ['/inbox', '/inbox/creators', '/inbox/publishers', '/inbox/apply']) {
      expect(resolveSidebarSectionLabel(p, '')).toBe('取り込み');
      expect(isInboxPath(p)).toBe(true);
    }
  });

  it('/inbox で始まるだけの別の URL は取り込みに含めない', () => {
    expect(isInboxPath('/inboxes')).toBe(false);
    expect(isInboxPath('/admin/users')).toBe(false);
  });

  it('ダッシュボードとマスターデータ管理は従来どおりのセクション名', () => {
    expect(resolveSidebarSectionLabel('/dashboard/default', '')).toBe('ダッシュボード');
    expect(resolveSidebarSectionLabel('/master/tags', '')).toBe('マスターデータ管理');
  });

  // `/contents` はコンテンツとマイリストが共有する URL で、どちらが現在地かは
  // クエリのマーカーだけで決まる（→ contentListQuery の JSDoc）。pathname だけで
  // 判定する実装に戻ると、マイリストから開いてもヘッダーが「作品」になる
  it('/contents は list マーカーの有無でコンテンツ / マイリストに分かれる', () => {
    expect(resolveSidebarSectionLabel('/contents', '')).toBe('作品');
    expect(resolveSidebarSectionLabel('/contents', '?list=1&from=list')).toBe('マイリスト');
    // 一覧でリスト絞り込みをかけただけ（マーカー無し）は現在地がコンテンツのまま
    expect(resolveSidebarSectionLabel('/contents', '?list=1')).toBe('作品');
  });

  it('作品詳細も一覧と同じ規則（マーカーを引き継ぐ）', () => {
    expect(resolveSidebarSectionLabel('/contents/123', '')).toBe('作品');
    expect(resolveSidebarSectionLabel('/contents/123', '?list=1&from=list')).toBe('マイリスト');
  });

  it('ゴミ箱はコンテンツの一員', () => {
    expect(resolveSidebarSectionLabel('/trash', '')).toBe('作品');
  });

  it('作品追加は作品ではなく「作品追加」', () => {
    expect(resolveSidebarSectionLabel('/contents/add/purchase', '')).toBe('作品追加');
  });

  // playlists と同じく専用ページを持つので pathname だけで決まる。重なると先に宣言された節の名前が出る
  it('/bookmark-lists 配下は「ブックマークリスト」', () => {
    expect(resolveSidebarSectionLabel('/bookmark-lists/3', '')).toBe('ブックマークリスト');
    expect(resolveSidebarSectionLabel('/playlists/3', '')).toBe('プレイリスト');
  });

  it('どのセクションにも属さないパスは空文字', () => {
    expect(resolveSidebarSectionLabel('/nope', '')).toBe('');
  });
});
