import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DashboardNarrowList } from './DashboardNarrowList';
import { addGroup, addWidget } from '../../utils/dashboardFactory';
import { EMPTY_DASHBOARD_BODY, type DashboardBody } from '../../types/dashboard';
import { resetWidgetContentsForTest } from '../../hooks/useWidgetContents';

// 作品リストウィジェットが中で API を叩くので、外部依存だけモックする
vi.mock('../../services/api', () => ({
  api: { getContents: vi.fn().mockResolvedValue({ items: [], totalCount: 0 }) }
}));

const COLS = 24;

beforeEach(() => {
  resetWidgetContentsForTest();
});

function renderList(body: DashboardBody) {
  return render(
    <MemoryRouter>
      <DashboardNarrowList body={body} />
    </MemoryRouter>
  );
}

describe('DashboardNarrowList', () => {
  it('グループの見出しを出す', () => {
    const body = addGroup(EMPTY_DASHBOARD_BODY, COLS, 'お気に入り');
    renderList(body);

    expect(screen.getByRole('heading', { name: 'お気に入り' })).toBeInTheDocument();
  });

  it('見出しの無いグループは見出し行を描かない（単体ウィジェット用の透明グループ）', () => {
    const body = addWidget(EMPTY_DASHBOARD_BODY, 'text', null, COLS);
    renderList(body);

    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('空の body では何も描かない', () => {
    const { container } = renderList(EMPTY_DASHBOARD_BODY);
    expect(container).toBeEmptyDOMElement();
  });

  // 2次元配置を縦に潰すので、読む順（上から下、同じ行なら左から右）が保たれることが要件
  it('グループを読む順に縦へ積む', () => {
    const first = addGroup(EMPTY_DASHBOARD_BODY, COLS, '上のまとまり');
    const second = addGroup(first, COLS, '下のまとまり');
    renderList(second);

    const headings = screen.getAllByRole('heading').map((h) => h.textContent);
    expect(headings).toEqual(['上のまとまり', '下のまとまり']);
  });

  // 行高は端末幅で変わるので px を持ち込めない。縦横比だけを引き継ぐ
  it('ウィジェットの縦横比を aspect-ratio として引き継ぐ', () => {
    const body = addWidget(EMPTY_DASHBOARD_BODY, 'text', null, COLS);
    const { layout } = body.groups[0].widgets[0];
    const { container } = renderList(body);

    const box = container.querySelector('[style*="aspect-ratio"]');
    expect(box).toHaveStyle({ aspectRatio: `${layout.w} / ${layout.h}` });
  });
});
