import { describe, it, expect } from 'vitest';
import { Home, Trash2, ListFilter } from 'lucide-react';
import {
  CONTENTS_ALL_PAGE,
  CONTENTS_TRASH_PAGE,
  buildContentsPageGroups,
  resolveContentsNavLocation
} from './contentsSectionPages';
import { visiblePages } from './sidebarPages';
import { createMockCustomView } from '../../test-utils/mockCustomView';
import { buildViewSearch } from '../../utils/customViewQuery';
import { getViewIcon } from '../../utils/viewIcons';

const views = [
  createMockCustomView({ id: 'v1', name: '未読の漫画', icon: 'list-filter' }),
  createMockCustomView({ id: 'v2', name: '音声', icon: 'unknown-key', query: 'ct=audio' })
];

describe('固定ページ', () => {
  it('すべて / ゴミ箱の定義', () => {
    expect(CONTENTS_ALL_PAGE).toMatchObject({
      label: 'すべての作品',
      to: '/contents',
      icon: Home
    });
    expect(CONTENTS_TRASH_PAGE).toMatchObject({
      label: 'ゴミ箱',
      to: '/trash',
      icon: Trash2,
      adminOnly: true
    });
  });

  it('ゴミ箱は一般ユーザーには見えない', () => {
    expect(visiblePages([CONTENTS_TRASH_PAGE], false)).toEqual([]);
    expect(visiblePages([CONTENTS_TRASH_PAGE], true)).toHaveLength(1);
  });
});

describe('buildContentsPageGroups', () => {
  it('ビュー 0 件なら節を作らない', () => {
    const groups = buildContentsPageGroups([]);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.pages).toEqual([CONTENTS_ALL_PAGE]);
    expect(groups[1]?.pages).toEqual([CONTENTS_TRASH_PAGE]);
  });

  it('ビューがあれば「カスタムビュー」節が間に入る', () => {
    const groups = buildContentsPageGroups(views);
    expect(groups.map((g) => g.label)).toEqual([undefined, 'カスタムビュー', undefined]);
    const pages = groups[1]!.pages;
    expect(pages.map((p) => p.label)).toEqual(['未読の漫画', '音声']);
    expect(pages[0]).toMatchObject({
      to: `/contents?${buildViewSearch(views[0]!)}`,
      match: 'exact',
      icon: ListFilter
    });
    expect(pages[1]!.icon).toBe(getViewIcon('unknown-key'));
  });
});

describe('resolveContentsNavLocation', () => {
  const to1 = `/contents?${buildViewSearch(views[0]!)}`;

  it('view 無しの /contents はすべて', () => {
    const loc = resolveContentsNavLocation('/contents', '', views)!;
    expect(loc.section.id).toBe('contents');
    expect(loc.page).toBe(CONTENTS_ALL_PAGE);
    expect(loc.groups).toHaveLength(3);
  });

  it('view があり見つかればそのビュー', () => {
    const loc = resolveContentsNavLocation('/contents', '?view=v1&ct=manga', views)!;
    expect(loc.page?.label).toBe('未読の漫画');
    expect(loc.page?.to).toBe(to1);
  });

  it('view が見つからなければすべて', () => {
    expect(resolveContentsNavLocation('/contents', '?view=zzz', views)!.page).toBe(
      CONTENTS_ALL_PAGE
    );
  });

  it('ビュー未取得（null）なら page は null', () => {
    const loc = resolveContentsNavLocation('/contents', '?view=v1', null)!;
    expect(loc.page).toBeNull();
    expect(loc.section.id).toBe('contents');
  });

  it('/trash はゴミ箱', () => {
    expect(resolveContentsNavLocation('/trash', '', views)!.page).toBe(CONTENTS_TRASH_PAGE);
  });

  it('詳細ページは page null', () => {
    const loc = resolveContentsNavLocation('/contents/123', '', views)!;
    expect(loc.section.id).toBe('contents');
    expect(loc.page).toBeNull();
  });

  it('マイリスト経由はセクション名だけ（groups なし）', () => {
    const loc = resolveContentsNavLocation('/contents', '?list=3&from=list', views)!;
    expect(loc.section.id).toBe('lists');
    expect(loc.page).toBeNull();
    expect(loc.groups).toBeUndefined();
  });

  it('他セクションは resolveNavLocation にそのまま委譲', () => {
    expect(resolveContentsNavLocation('/creators', '', views)!.section.id).toBe('catalog');
    expect(resolveContentsNavLocation('/nowhere', '', views)).toBeNull();
  });
});
