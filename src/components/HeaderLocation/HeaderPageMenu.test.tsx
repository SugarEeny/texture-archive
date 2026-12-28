import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { HeaderPageMenu } from './HeaderPageMenu';
import { Home } from 'lucide-react';
import { resolveNavLocation, type SectionPageGroup } from '../Sidebar/sidebarPages';

function Probe() {
  return <div data-testid='loc'>{useLocation().pathname}</div>;
}

function setup(
  pathname: string,
  isAdmin = true,
  groups?: readonly SectionPageGroup[],
  extra: { badges?: Record<string, number>; attention?: boolean } = {}
) {
  const loc = resolveNavLocation(pathname, '');
  if (!loc || !loc.page) throw new Error('unresolved');
  render(
    <MemoryRouter initialEntries={[pathname]}>
      <HeaderPageMenu
        lead={<span>lead</span>}
        section={loc.section}
        page={loc.page}
        groups={groups ?? [{ pages: loc.pages }]}
        isAdmin={isAdmin}
        {...extra}
      />
      <Probe />
    </MemoryRouter>
  );
}

describe('HeaderPageMenu', () => {
  it('トリガーにページ名が出て、閉じている間は項目が無い', () => {
    setup('/creators');
    expect(screen.getByRole('button', { name: /クリエイター/ })).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('開くと見出しに shortLabel、兄弟がサイドバーの順で並び、現在地だけ aria-current', async () => {
    setup('/series');
    await userEvent.click(screen.getByRole('button', { name: /シリーズ/ }));
    expect(screen.getByText('カタログ')).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual([
      'クリエイター',
      'パブリッシャー',
      'シリーズ',
      'タグ'
    ]);
    const current = links.filter((l) => l.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('シリーズ');
  });

  it('項目を押すと遷移して閉じる', async () => {
    setup('/creators');
    await userEvent.click(screen.getByRole('button', { name: /クリエイター/ }));
    await userEvent.click(screen.getByRole('link', { name: 'タグ' }));
    expect(screen.getByTestId('loc')).toHaveTextContent('/tags');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('非 admin には adminOnly の項目が出ない', async () => {
    setup('/storage', false);
    await userEvent.click(screen.getByRole('button', { name: /ストレージ/ }));
    const labels = screen.getAllByRole('link').map((l) => l.textContent);
    expect(labels).toEqual(['ストレージ', '統計', '設定']);
  });

  it('暗幕を押すと閉じる', async () => {
    setup('/creators');
    await userEvent.click(screen.getByRole('button', { name: /クリエイター/ }));
    await userEvent.click(screen.getByTestId('header-page-menu-scrim'));
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  describe('グループ', () => {
    const page = (label: string, to: string, adminOnly = false) => ({
      label,
      icon: Home,
      to,
      match: 'exact' as const,
      adminOnly
    });

    it('節見出しが出て、区切り線はグループ数 - 1 本', async () => {
      setup('/creators', true, [
        { pages: [page('A', '/creators')] },
        { label: 'ビュー群', pages: [page('B', '/b')] },
        { pages: [page('C', '/c')] }
      ]);
      await userEvent.click(screen.getByRole('button', { name: /クリエイター/ }));
      expect(screen.getByText('ビュー群')).toBeInTheDocument();
      expect(screen.getAllByRole('separator')).toHaveLength(2);
    });

    it('一般ユーザーでは adminOnly だけのグループが区切り線ごと消える', async () => {
      setup('/creators', false, [
        { pages: [page('A', '/creators')] },
        { label: '管理だけ', pages: [page('B', '/b', true)] },
        { pages: [page('C', '/c')] }
      ]);
      await userEvent.click(screen.getByRole('button', { name: /クリエイター/ }));
      expect(screen.queryByText('管理だけ')).not.toBeInTheDocument();
      expect(screen.getAllByRole('separator')).toHaveLength(1);
    });

    it('静的セクション（グループ 1 つ）には区切り線が無い', async () => {
      setup('/creators');
      await userEvent.click(screen.getByRole('button', { name: /クリエイター/ }));
      expect(screen.queryByRole('separator')).not.toBeInTheDocument();
    });
  });

  describe('件数バッジと未処理の点', () => {
    const badges = { '/inbox': 0, '/inbox/creators': 3 };

    it('badges を項目の右端に出し、0 の行には出さない。現在地の行は bg-card', async () => {
      setup('/inbox/creators', true, undefined, { badges });
      await userEvent.click(screen.getByRole('button', { name: /クリエイター/ }));
      const links = screen.getAllByRole('link');
      const byText = (t: string) => links.find((l) => l.textContent?.startsWith(t));
      const current = screen.getByText('3');
      expect(current).toHaveClass('bg-card');
      expect(byText('作品')?.textContent).not.toMatch(/\d/);
      expect(document.querySelector('svg.lucide-check')).toBeNull();
    });

    it('badges が無ければ何も出ない', async () => {
      setup('/creators');
      await userEvent.click(screen.getByRole('button', { name: /クリエイター/ }));
      expect(screen.queryByText(/^\d+$/)).not.toBeInTheDocument();
    });

    it('attention のとき点と sr-only の文言が出る', () => {
      setup('/inbox/creators', true, undefined, { attention: true });
      expect(screen.getByTestId('attention-dot')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /未処理あり/ })).toBeInTheDocument();
    });

    it('attention が無ければ点も文言も出ない', () => {
      setup('/inbox/creators');
      expect(screen.queryByTestId('attention-dot')).not.toBeInTheDocument();
      expect(screen.queryByText(/未処理あり/)).not.toBeInTheDocument();
    });
  });
});
