import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import CreatorDetailPage from './CreatorDetailPage';
import { usePeopleProfile } from '../hooks/usePeopleProfile';
import { useInfiniteContents } from '../hooks/useInfiniteContents';
import { resetCatalogWorksLayoutStoreForTest } from '../utils/catalogWorksLayoutStore';
import type { CreatorProfile } from '../services/api';

vi.mock('../hooks/usePeopleProfile');
vi.mock('../hooks/useInfiniteContents');

// PeopleWorksSection 自体（ContentList を含む）は PeopleWorksSection.test.tsx が担当する。
// ここでは CreatorDetailPage が正しい props（sortState/creatorId 由来の一覧結果）を
// 組み立てて渡していることだけを、受け取った props を data 属性で公開するスタブで検証する
vi.mock('../components/people/PeopleWorksSection', () => ({
  PeopleWorksSection: ({
    products,
    layout,
    onLayoutChange,
    toolbarStart
  }: {
    products: { id: number }[];
    layout?: string;
    onLayoutChange?: (next: 'card' | 'gallery') => void;
    toolbarStart?: React.ReactNode;
  }) => (
    <div data-testid='works-section-stub' data-count={products.length} data-layout={layout}>
      {toolbarStart}
      <button type='button' onClick={() => onLayoutChange?.('gallery')}>
        ギャラリーへ
      </button>
    </div>
  )
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return { ...actual, useNavigate: () => mockNavigate };
});

const mockProfile: CreatorProfile = {
  id: 12,
  name: 'ゆうき',
  distinguishingText: null,
  iconPath: null,
  coverPath: null,
  adult: null,
  totalCount: 3,
  aliases: [],
  roleCounts: [{ roleId: 'author', roleName: '作者', count: 3 }],
  links: [
    {
      id: 1,
      url: 'https://example.com/creators/12',
      label: '公式サイト',
      sortOrder: 0,
      platform: null,
      resolvedBy: null
    }
  ]
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path='/creators/:id' element={<CreatorDetailPage />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetCatalogWorksLayoutStoreForTest();
  vi.mocked(usePeopleProfile).mockReturnValue({
    // モックの型は最後のオーバーロード（series）に固定されるため、他種別の profile は never で通す
    profile: mockProfile as never,
    isLoading: false,
    notFound: false
  });
  vi.mocked(useInfiniteContents).mockReturnValue({
    products: [{ id: 1 }, { id: 2 }] as never,
    isLoading: false,
    hasMore: false,
    totalCount: 2,
    loadMore: vi.fn(),
    refetch: vi.fn(),
    cacheKey: 'key'
  });
});

describe('CreatorDetailPage', () => {
  it('isLoading=true のときスピナーを表示する', () => {
    vi.mocked(usePeopleProfile).mockReturnValue({
      profile: null,
      isLoading: true,
      notFound: false
    });
    renderAt('/creators/12');
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('notFound のとき「見つかりません」を表示する', () => {
    vi.mocked(usePeopleProfile).mockReturnValue({
      profile: null,
      isLoading: false,
      notFound: true
    });
    renderAt('/creators/999');
    expect(screen.getByText(/見つかりません/)).toBeInTheDocument();
  });

  it('プロフィール取得後にヘッダーと作品一覧を表示する', () => {
    renderAt('/creators/12');
    expect(screen.getByText('ゆうき')).toBeInTheDocument();
    expect(screen.getByTestId('works-section-stub')).toHaveAttribute('data-count', '2');
  });

  it('プロフィールの外部リンクをヘッダーに表示する', () => {
    renderAt('/creators/12');
    expect(screen.getByRole('link', { name: '公式サイト' })).toHaveAttribute(
      'href',
      'https://example.com/creators/12'
    );
  });

  it('profile.coverPath があればヘッダーにカバーの帯を出す', () => {
    const withCover: CreatorProfile = { ...mockProfile, coverPath: 'cover-0123456789ab.webp' };
    vi.mocked(usePeopleProfile).mockReturnValue({
      profile: withCover as never,
      isLoading: false,
      notFound: false
    });
    const { container } = renderAt('/creators/12');
    const band = container.querySelector('img[alt=""]');
    expect(band?.getAttribute('src')).toMatch(/^\/api\/media\/creators\/12\/cover\?v=/);
  });

  it('profile.adult が true なら名前の横に R18 を出し、null では出さない', () => {
    const { unmount } = renderAt('/creators/12');
    expect(screen.queryByText('R18')).not.toBeInTheDocument();
    unmount();
    vi.mocked(usePeopleProfile).mockReturnValue({
      profile: { ...mockProfile, adult: true } as never,
      isLoading: false,
      notFound: false
    });
    renderAt('/creators/12');
    expect(screen.getByText('R18')).toBeInTheDocument();
  });

  it('coverPath が null なら帯を出さない', () => {
    const { container } = renderAt('/creators/12');
    expect(container.querySelector('img[alt=""]')).toBeNull();
  });

  it('URL の id を数値化して usePeopleProfile へ渡す', () => {
    renderAt('/creators/12');
    expect(usePeopleProfile).toHaveBeenCalledWith('creator', 12);
  });

  it('useInfiniteContents に creatorId を渡す', () => {
    renderAt('/creators/12');
    expect(useInfiniteContents).toHaveBeenCalledWith(
      20,
      '',
      expect.objectContaining({ creatorId: 12 })
    );
  });

  it('URL の role クエリを creatorRole として useInfiniteContents に渡す', () => {
    renderAt('/creators/12?role=illust');
    expect(useInfiniteContents).toHaveBeenCalledWith(
      20,
      '',
      expect.objectContaining({ creatorId: 12, creatorRole: 'illust' })
    );
  });

  // 作品カードが画面端に張り付かないよう、左右ガターはページルートが一括で持つ
  // （ヘッダー・ソート行・カードの左端を揃えるため。一覧ページと同じ FLUSH_PX_MASTER）
  it('ルート要素に一覧ページと同じ左右ガターが付く', () => {
    const { container } = renderAt('/creators/12');
    const className = container.firstElementChild?.className ?? '';
    expect(className).toContain('pl-[max(0px,1rem_-_env(safe-area-inset-left))]');
    expect(className).toContain('pr-[max(0px,1rem_-_env(safe-area-inset-right))]');
    expect(className).toContain('sm:pl-[max(0px,2rem_-_env(safe-area-inset-left))]');
    expect(className).toContain('sm:pr-[max(0px,2rem_-_env(safe-area-inset-right))]');
  });

  it('役割チップをクリックすると URL の role が更新される', async () => {
    renderAt('/creators/12');
    await userEvent.click(screen.getByRole('button', { name: /作者/ }));
    expect(useInfiniteContents).toHaveBeenLastCalledWith(
      20,
      '',
      expect.objectContaining({ creatorId: 12, creatorRole: 'author' })
    );
  });

  it('作品一覧の表示形式は詳細ページ共通の設定を使い、切り替えると保存される', async () => {
    renderAt('/creators/12');
    expect(screen.getByTestId('works-section-stub')).toHaveAttribute('data-layout', 'card');
    await userEvent.click(screen.getByRole('button', { name: 'ギャラリーへ' }));
    expect(screen.getByTestId('works-section-stub')).toHaveAttribute('data-layout', 'gallery');
    expect(localStorage.getItem('ta:catalog:worksLayout')).toBe('gallery');
  });
});
