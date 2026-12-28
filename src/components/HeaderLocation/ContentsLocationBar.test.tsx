import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { ContentsLocationBar } from './ContentsLocationBar';
import { resetCustomViewsForTest } from '../../utils/customViewsStore';
import { resetContentsViewStoreForTest } from '../../utils/contentsViewStore';
import { resetFilterTagDataForTest } from '../../hooks/useFilterTagData';
import { createMockCustomView } from '../../test-utils/mockCustomView';
import { api } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import type { AuthContextValue } from '../../contexts/AuthContext';

vi.mock('../../contexts/AuthContext');
vi.mock('../../services/api', () => ({
  api: {
    getAllTags: vi.fn().mockResolvedValue([]),
    getTagCategories: vi.fn().mockResolvedValue([]),
    getTagSuggestions: vi.fn().mockResolvedValue([]),
    getCustomViews: vi.fn(),
    updateCustomViews: vi.fn().mockImplementation((views) => Promise.resolve(views))
  }
}));

const viewA = createMockCustomView({ id: 'v1', name: '未読の漫画', query: 'ct=manga' });
const viewB = createMockCustomView({ id: 'v2', name: '今月買ったもの', query: 'pt=purchase' });

function Probe() {
  const l = useLocation();
  return <div data-testid='loc'>{l.pathname + l.search}</div>;
}

function setup(url = '/contents', isAdmin = true) {
  vi.mocked(useAuth).mockReturnValue({ isAdmin } as AuthContextValue);
  return render(
    <MemoryRouter initialEntries={[url]}>
      <ContentsLocationBar />
      <Probe />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetCustomViewsForTest();
  resetContentsViewStoreForTest();
  resetFilterTagDataForTest();
  vi.mocked(api.getCustomViews).mockResolvedValue([viewA, viewB]);
});

describe('ContentsLocationBar', () => {
  it('「作品 › すべての作品」と「表示・絞り込み」が出る', async () => {
    setup();
    expect(await screen.findByRole('button', { name: /すべての作品/ })).toBeInTheDocument();
    expect(screen.getByText('作品')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /表示・絞り込み/ })).toBeInTheDocument();
  });

  it('?view= があればビュー名が出る', async () => {
    setup('/contents?view=v2&pt=purchase');
    // Radix の PopoverTrigger は PopoverAnchor の登録後に一度作り直される。findBy で掴んだ要素は
    // 外れていることがあるので、毎回引き直して確かめる
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /今月買ったもの/ })).toBeInTheDocument()
    );
  });

  it('/trash ではゴミ箱が出る', async () => {
    setup('/trash');
    expect(await screen.findByRole('button', { name: /ゴミ箱/ })).toBeInTheDocument();
  });

  it('メニューにビューの節と区切り線が出る', async () => {
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /すべての作品/ }));
    expect(screen.getByText('カスタムビュー')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '未読の漫画' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ゴミ箱' })).toBeInTheDocument();
    expect(screen.getAllByRole('separator')).toHaveLength(2);
  });

  it('ビューが 0 件なら節が出ない', async () => {
    vi.mocked(api.getCustomViews).mockResolvedValue([]);
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /すべての作品/ }));
    expect(screen.queryByText('カスタムビュー')).not.toBeInTheDocument();
    expect(screen.getAllByRole('separator')).toHaveLength(1);
  });

  it('ビューを押すと遷移してメニューが閉じる', async () => {
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /すべての作品/ }));
    await userEvent.click(screen.getByRole('link', { name: '未読の漫画' }));
    expect(screen.getByTestId('loc')).toHaveTextContent('view=v1');
    expect(screen.queryByRole('link', { name: '未読の漫画' })).not.toBeInTheDocument();
  });
});
