import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { BottomNav } from './BottomNav';
import {
  resetContentListsStoreForTest,
  seedContentListsForTest
} from '../../utils/contentListsStore';
import { api } from '../../services/api';
import type { ContentListMeta, ContentListsResponse } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: { getContentLists: vi.fn() }
}));

function meta(over: Partial<ContentListMeta> & { id: number }): ContentListMeta {
  return {
    name: `リスト${over.id}`,
    icon: 'list-filter',
    isShared: false,
    isSystem: false,
    isOwner: true,
    ownerName: 'me',
    itemCount: 0,
    ...over
  };
}

const RESPONSE: ContentListsResponse = {
  lists: [meta({ id: 9, name: 'お気に入り', isSystem: true }), meta({ id: 2, name: '積読' })],
  items: []
};

/** 遷移先を可視化する。navigate をモックせず実際のルーティングで確認する */
function LocationProbe() {
  const location = useLocation();
  return <div data-testid='location'>{`${location.pathname}${location.search}`}</div>;
}

function renderNav({
  entry = '/contents',
  onMenuClick = vi.fn(),
  open = true
}: { entry?: string; onMenuClick?: () => void; open?: boolean } = {}) {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <BottomNav open={open} onMenuClick={onMenuClick} />
      <Routes>
        <Route path='*' element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  );
  return { onMenuClick };
}

describe('BottomNav', () => {
  beforeEach(() => {
    resetContentListsStoreForTest();
    vi.mocked(api).getContentLists.mockResolvedValue(RESPONSE);
    seedContentListsForTest(RESPONSE);
  });

  it('主要3ページとメニューの4タブを表示する', () => {
    renderNav();
    expect(screen.getByRole('button', { name: '作品' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'お気に入り' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '設定' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'メニュー' })).toBeInTheDocument();
  });

  it('現在地のタブに aria-current が付く', () => {
    renderNav({ entry: '/settings' });
    expect(screen.getByRole('button', { name: '設定' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: '作品' })).not.toHaveAttribute('aria-current');
  });

  it('お気に入りタブはお気に入りリストの URL へ遷移する', async () => {
    renderNav();
    await userEvent.click(screen.getByRole('button', { name: 'お気に入り' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/contents?list=9&from=list');
  });

  it('コンテンツタブは絞り込みを落として素の一覧へ戻す', async () => {
    renderNav({ entry: '/contents?q=abc&ct=1' });
    await userEvent.click(screen.getByRole('button', { name: '作品' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/contents');
    expect(screen.getByTestId('location')).not.toHaveTextContent('q=abc');
  });

  it('設定タブは /settings へ遷移する', async () => {
    renderNav();
    await userEvent.click(screen.getByRole('button', { name: '設定' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/settings');
  });

  it('メニュータブはページ遷移せず onMenuClick を呼ぶ', async () => {
    const { onMenuClick } = renderNav();
    await userEvent.click(screen.getByRole('button', { name: 'メニュー' }));
    expect(onMenuClick).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('location')).toHaveTextContent('/contents');
  });

  it('マイリスト未取得ならお気に入りタブを無効化する（タブの位置は動かさない）', async () => {
    resetContentListsStoreForTest();
    // 取得を解決させない。seed 済みの状態へ勝手に切り替わるとテストが不安定になる
    vi.mocked(api).getContentLists.mockReturnValue(new Promise(() => {}));
    renderNav();
    const favorites = screen.getByRole('button', { name: 'お気に入り' });
    expect(favorites).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(favorites);
    expect(screen.getByTestId('location')).toHaveTextContent('/contents');
  });

  it('open=false では画面外へ引っ込めて操作を受け付けない', () => {
    renderNav({ open: false });
    const nav = screen.getByRole('navigation', { name: '主要ページ' });
    expect(nav).toHaveClass('translate-y-full');
    expect(nav).toHaveClass('pointer-events-none');
  });

  it('先頭に戻すため main-scroll-container のスクロール位置をリセットする', async () => {
    const scroller = document.createElement('div');
    scroller.id = 'main-scroll-container';
    const scrollTo = vi.fn();
    scroller.scrollTo = scrollTo;
    document.body.appendChild(scroller);

    renderNav();
    await userEvent.click(screen.getByRole('button', { name: '作品' }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });

    scroller.remove();
  });
});
