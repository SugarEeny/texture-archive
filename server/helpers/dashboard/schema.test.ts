import { describe, it, expect } from 'vitest';
import {
  boxStyleSchema,
  gridRectSchema,
  contentListWidgetSchema,
  contentSingleWidgetSchema,
  linkWidgetSchema,
  dashboardWidgetSchema,
  dashboardGroupSchema,
  dashboardBodySchema,
  createDashboardSchema,
  patchDashboardSchema,
  reorderDashboardsSchema
} from './schema';
import { parseDashboardBody, serializeDashboardBody } from './body';

/** 最小限の有効なウィジェット。各テストで必要なキーだけ上書きして使う */
function widget(over: Record<string, unknown> = {}) {
  return { id: 'w1', layout: { x: 0, y: 0, w: 4, h: 3 }, type: 'text', ...over };
}

function group(over: Record<string, unknown> = {}) {
  return { id: 'g1', layout: { x: 0, y: 0, w: 12, h: 6 }, ...over };
}

describe('gridRectSchema', () => {
  it('幅・高さ 0 を拒否する（潰れたアイテムは掴めなくなるため）', () => {
    expect(gridRectSchema.safeParse({ x: 0, y: 0, w: 0, h: 1 }).success).toBe(false);
    expect(gridRectSchema.safeParse({ x: 0, y: 0, w: 1, h: 0 }).success).toBe(false);
  });

  it('負の座標を拒否する', () => {
    expect(gridRectSchema.safeParse({ x: -1, y: 0, w: 1, h: 1 }).success).toBe(false);
  });

  it('小数を拒否する', () => {
    expect(gridRectSchema.safeParse({ x: 0.5, y: 0, w: 1, h: 1 }).success).toBe(false);
  });
});

describe('boxStyleSchema', () => {
  it('空オブジェクトから既定値を埋める', () => {
    expect(boxStyleSchema.parse({})).toEqual({
      surface: 'none',
      bgOpacity: 1,
      border: 'none',
      borderSides: { top: true, right: true, bottom: true, left: true },
      radius: 'md',
      overflow: 'clip',
      rotate: 0
    });
  });

  it('任意色は #rrggbb のみ受け付ける', () => {
    expect(boxStyleSchema.safeParse({ bg: '#1a73e8' }).success).toBe(true);
    expect(boxStyleSchema.safeParse({ bg: 'red' }).success).toBe(false);
    expect(boxStyleSchema.safeParse({ bg: '#fff' }).success).toBe(false);
  });

  it('回転は ±180 度まで', () => {
    expect(boxStyleSchema.safeParse({ rotate: 180 }).success).toBe(true);
    expect(boxStyleSchema.safeParse({ rotate: 181 }).success).toBe(false);
  });

  it('未知のキーを拒否する', () => {
    expect(boxStyleSchema.safeParse({ boxShadow: '0 0 4px' }).success).toBe(false);
  });
});

describe('ウィジェット', () => {
  it('content-list は既定値を埋める', () => {
    const parsed = contentListWidgetSchema.parse(widget({ type: 'content-list' }));
    expect(parsed).toMatchObject({
      query: '',
      limit: 12,
      display: 'tile',
      showTitle: true,
      showBadge: true
    });
    // style を省略しても既定のボックススタイルが入る
    expect(parsed.style.surface).toBe('none');
  });

  it('content-single の contentId は未選択を null で表す', () => {
    expect(
      contentSingleWidgetSchema.parse(widget({ type: 'content-single' })).contentId
    ).toBeNull();
  });

  it('type で判別ユニオンが分岐する', () => {
    const parsed = dashboardWidgetSchema.parse(widget({ type: 'content-single' }));
    expect(parsed.type).toBe('content-single');
    // text 固有のキーは content-single では未知キーとして弾かれる
    expect(
      dashboardWidgetSchema.safeParse(widget({ type: 'content-single', align: 'left' })).success
    ).toBe(false);
  });

  it('未知の type を拒否する', () => {
    expect(dashboardWidgetSchema.safeParse(widget({ type: 'image' })).success).toBe(false);
  });
});

describe('linkWidgetSchema の href', () => {
  function link(href: string) {
    return linkWidgetSchema.safeParse(
      widget({ type: 'link', items: [{ id: 'i1', label: 'テスト', href }] })
    ).success;
  }

  it('アプリ内の絶対パスを受け付ける', () => {
    expect(link('/contents?list=3')).toBe(true);
    expect(link('/')).toBe(true);
  });

  it('javascript: を拒否する（公開ダッシュボード経由で他ユーザーに踏ませられるため）', () => {
    expect(link('javascript:alert(1)')).toBe(false);
  });

  it('外部 URL とプロトコル相対 URL を拒否する', () => {
    expect(link('https://example.com')).toBe(false);
    expect(link('//example.com')).toBe(false);
  });

  it('相対パスを拒否する', () => {
    expect(link('contents')).toBe(false);
  });
});

describe('dashboardGroupSchema', () => {
  it('title 省略時は見出し無し（undefined）', () => {
    expect(dashboardGroupSchema.parse(group()).title).toBeUndefined();
  });

  it('innerCols の既定は 12 で、6/12/24 以外を拒否する', () => {
    expect(dashboardGroupSchema.parse(group()).innerCols).toBe(12);
    expect(dashboardGroupSchema.safeParse(group({ innerCols: 16 })).success).toBe(false);
  });

  it('widgets 省略時は空配列', () => {
    expect(dashboardGroupSchema.parse(group()).widgets).toEqual([]);
  });
});

describe('dashboardBodySchema の ID 重複検査', () => {
  it('グループ ID の重複を拒否する', () => {
    const result = dashboardBodySchema.safeParse({
      groups: [group({ id: 'g1' }), group({ id: 'g1' })]
    });
    expect(result.success).toBe(false);
  });

  it('ウィジェット ID の重複を拒否する', () => {
    const result = dashboardBodySchema.safeParse({
      groups: [group({ widgets: [widget({ id: 'w1' }), widget({ id: 'w1' })] })]
    });
    expect(result.success).toBe(false);
  });

  it('グループとウィジェットで ID が衝突しても拒否する（React の key が衝突するため）', () => {
    const result = dashboardBodySchema.safeParse({
      groups: [group({ id: 'x', widgets: [widget({ id: 'x' })] })]
    });
    expect(result.success).toBe(false);
  });

  it('別グループ間で重複していなければ通る', () => {
    const result = dashboardBodySchema.safeParse({
      groups: [
        group({ id: 'g1', widgets: [widget({ id: 'w1' })] }),
        group({ id: 'g2', widgets: [widget({ id: 'w2' })] })
      ]
    });
    expect(result.success).toBe(true);
  });
});

describe('ルート入力スキーマ', () => {
  it('createDashboardSchema は name だけで既定値を埋める', () => {
    expect(createDashboardSchema.parse({ name: 'マイダッシュ' })).toEqual({
      name: 'マイダッシュ',
      icon: 'layout-dashboard',
      isPublic: false,
      cols: 24,
      fitMode: 'scroll',
      rowHeight: 40,
      rows: 16,
      allowOverlap: false,
      body: { groups: [] }
    });
  });

  it('cols は 12/24/48 のみ', () => {
    expect(createDashboardSchema.safeParse({ name: 'a', cols: 20 }).success).toBe(false);
  });

  it('patchDashboardSchema は空オブジェクトを拒否する', () => {
    expect(patchDashboardSchema.safeParse({}).success).toBe(false);
    expect(patchDashboardSchema.safeParse({ isPublic: true }).success).toBe(true);
  });

  it('patchDashboardSchema は body を受け付けない（メタ専用のため）', () => {
    expect(patchDashboardSchema.safeParse({ body: { groups: [] } }).success).toBe(false);
  });

  it('reorderDashboardsSchema は ID 配列を受け取る', () => {
    expect(reorderDashboardsSchema.parse({ ids: ['a', 'b'] }).ids).toEqual(['a', 'b']);
    expect(reorderDashboardsSchema.safeParse({ ids: [1] }).success).toBe(false);
  });
});

describe('parseDashboardBody', () => {
  it('往復して同じ値になる', () => {
    const body = dashboardBodySchema.parse({
      groups: [group({ widgets: [widget({ type: 'content-list' })] })]
    });
    expect(parseDashboardBody(serializeDashboardBody(body), 'd1')).toEqual(body);
  });

  it('JSON として壊れていたら空のキャンバスへ倒す（1件の破損で一覧 API を落とさない）', () => {
    expect(parseDashboardBody('{ broken', 'd1')).toEqual({ groups: [] });
  });

  it('スキーマに一致しなければ空のキャンバスへ倒す', () => {
    expect(parseDashboardBody(JSON.stringify({ groups: [{ id: 'g1' }] }), 'd1')).toEqual({
      groups: []
    });
  });
});
