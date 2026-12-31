import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useEffect } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TagsPage from './TagsPage';
import { api } from '../services/api';
import type { TagOverviewItem } from '../services/api';
import { resetPeopleViewStoreForTest } from '../utils/peopleViewStore';

vi.mock('../services/api');

vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({ maturityRatings: [] })
}));

vi.mock('../contexts/useTagData', () => ({
  useTagData: () => ({
    tagCategories: [
      { id: 1, name: 'キャラ' },
      { id: 2, name: 'ジャンル' }
    ]
  })
}));

const STUB_SNAPSHOT = {
  gap: { column: 0, row: 0 },
  item: { width: 100, height: 100 },
  scrollTop: 1234,
  viewport: { width: 800, height: 600 }
};

// VirtuosoGrid は jsdom で動作しないためモック（PeopleCollection.test.tsx と同じ方針）。
// readyStateChanged / stateChanged はマウント後の useEffect で発火させ、
// isGridReady ゲートの解除とスナップショット通知を模倣する
vi.mock('react-virtuoso', () => ({
  VirtuosoGrid: ({
    totalCount,
    itemContent,
    components,
    readyStateChanged,
    stateChanged
  }: {
    totalCount: number;
    itemContent: (index: number) => React.ReactNode;
    components?: {
      List?: React.ComponentType<React.HTMLAttributes<HTMLDivElement>>;
      Item?: React.ComponentType<React.HTMLAttributes<HTMLDivElement>>;
    };
    readyStateChanged?: (ready: boolean) => void;
    stateChanged?: (state: typeof STUB_SNAPSHOT) => void;
  }) => {
    const List = components?.List ?? 'div';
    const Item = components?.Item ?? 'div';
    useEffect(() => {
      if (totalCount > 0) {
        stateChanged?.(STUB_SNAPSHOT);
        readyStateChanged?.(true);
      }
    }, [totalCount, readyStateChanged, stateChanged]);
    return (
      <List>
        {Array.from({ length: totalCount }, (_, i) => (
          <Item key={i}>{itemContent(i)}</Item>
        ))}
      </List>
    );
  }
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useNavigationType: () => 'POP'
}));

const t = (
  id: number,
  title: string,
  categoryId: number | null,
  contentCount: number
): TagOverviewItem => ({
  id,
  title,
  categoryId,
  iconPath: null,
  adult: false,
  contentCount,
  thumbnails: []
});

const TAGS = [t(1, 'うみ', 1, 3), t(2, 'あおい', 2, 10), t(3, 'いぶき', null, 1)];

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  resetPeopleViewStoreForTest();
  vi.mocked(api.getTagOverview).mockResolvedValue(TAGS);
});

async function renderPage() {
  render(<TagsPage />);
  await screen.findByText('うみ');
}

describe('TagsPage', () => {
  it('見出し「タグ」と、取得したタグの一覧を出す', async () => {
    await renderPage();
    expect(screen.getByText('タグ')).toBeInTheDocument();
    expect(screen.getByText('あおい')).toBeInTheDocument();
    expect(screen.getByText('いぶき')).toBeInTheDocument();
  });

  it('読み込み中はスピナー', () => {
    vi.mocked(api.getTagOverview).mockImplementation(() => new Promise(() => {}));
    render(<TagsPage />);
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('行にはカテゴリ名と作品数（未分類はカテゴリ無し）を出す', async () => {
    await renderPage();
    const row = screen.getByRole('button', { name: /うみ/ });
    expect(within(row).getByText(/キャラ\s*3 作品/)).toBeInTheDocument();
    expect(screen.getByText(/未分類\s*1 作品/)).toBeInTheDocument();
  });

  it('カテゴリのチップで絞り込める。件数は全体の内訳', async () => {
    await renderPage();
    expect(screen.getByRole('button', { name: /^すべて\s*3$/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^ジャンル\s*1$/ }));
    expect(screen.getByText('あおい')).toBeInTheDocument();
    expect(screen.queryByText('うみ')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /^未分類\s*1$/ }));
    expect(screen.getByText('いぶき')).toBeInTheDocument();
    expect(screen.queryByText('あおい')).toBeNull();
  });

  it('検索欄で絞り込める', async () => {
    await renderPage();
    await userEvent.type(screen.getByPlaceholderText('キーワードで絞り込み'), 'あお');
    expect(screen.getByText('あおい')).toBeInTheDocument();
    expect(screen.queryByText('うみ')).toBeNull();
  });

  it('作品数の少ない順に並べ替えられる', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(screen.getByRole('option', { name: '作品が少ない順' }));
    const names = screen
      .getAllByRole('button')
      .map((b) => b.textContent ?? '')
      .filter((text) => /^(うみ|あおい|いぶき)/.test(text));
    expect(names[0]).toContain('いぶき');
  });

  it('タグをクリックすると /tags/:id へ遷移する', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: /うみ/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/tags/1');
  });

  it('既定はリスト表示。トグルでカードにでき、people と表示形式を共有する（localStorage）', async () => {
    await renderPage();
    expect(screen.getByRole('button', { name: 'リスト表示' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await userEvent.click(screen.getByRole('button', { name: 'カード表示' }));
    expect(localStorage.getItem('ta:people:viewMode')).toBe('card');
  });

  it('既定状態ではスクロール位置を grid-state:tags:<表示形式> に保存し、絞り込み中は保存しない', async () => {
    const first = render(<TagsPage />);
    await screen.findByText('うみ');
    first.unmount();
    expect(sessionStorage.getItem('grid-state:tags:list')).not.toBeNull();
    sessionStorage.clear();
    const second = render(<TagsPage />);
    await screen.findByText('うみ');
    await userEvent.type(screen.getByPlaceholderText('キーワードで絞り込み'), 'あお');
    sessionStorage.clear();
    second.unmount();
    expect(sessionStorage.length).toBe(0);
  });

  it('0 件なら「データがありません」', async () => {
    vi.mocked(api.getTagOverview).mockResolvedValue([]);
    render(<TagsPage />);
    expect(await screen.findByText('データがありません')).toBeInTheDocument();
  });
});
