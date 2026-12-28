import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SectionPageList } from './SectionPageList';
import { SECTION_PAGES } from './sidebarPages';

function isActive(label: string): boolean {
  return screen.getByText(label).parentElement?.className.includes('bg-primary-soft') ?? false;
}

function setup(pathname: string, isAdmin = true, pages = SECTION_PAGES.catalog ?? []) {
  const navigate = vi.fn();
  render(
    <SectionPageList pages={pages} pathname={pathname} navigate={navigate} isAdmin={isAdmin} />
  );
  return { navigate };
}

describe('SectionPageList', () => {
  it('「タグ」の入口があり、押すと /tags へ移動する', async () => {
    const { navigate } = setup('/creators');
    await userEvent.click(screen.getByText('タグ'));
    expect(navigate).toHaveBeenCalledWith('/tags');
  });

  it('/tags/:id では「タグ」だけが現在地', () => {
    setup('/tags/5');
    expect(isActive('タグ')).toBe(true);
    expect(isActive('クリエイター')).toBe(false);
  });

  it('/master/tags では「タグ」は現在地にならない', () => {
    setup('/master/tags');
    expect(isActive('タグ')).toBe(false);
  });

  it('詳細ページ /creators/1 でも「クリエイター」が現在地', () => {
    setup('/creators/1');
    expect(isActive('クリエイター')).toBe(true);
  });

  it('/inbox/creators では「クリエイター」だけが現在地（作品は光らない）', () => {
    setup('/inbox/creators', true, SECTION_PAGES.inbox ?? []);
    expect(isActive('クリエイター')).toBe(true);
    expect(isActive('作品')).toBe(false);
  });

  it('/inbox/apply では作品が現在地', () => {
    setup('/inbox/apply', true, SECTION_PAGES.inbox ?? []);
    expect(isActive('作品')).toBe(true);
  });

  it('一般ユーザーには adminOnly のページを出さない', () => {
    const navigate = vi.fn();
    render(
      <SectionPageList
        pages={SECTION_PAGES.admin ?? []}
        pathname='/stats'
        navigate={navigate}
        isAdmin={false}
      />
    );
    expect(screen.queryByText('ユーザー管理')).toBeNull();
    expect(screen.getByText('統計')).toBeTruthy();
    expect(screen.getByText('設定')).toBeTruthy();
  });

  describe('件数バッジ', () => {
    it('badges のとおりに出し、0 の行には出さない', () => {
      render(
        <SectionPageList
          pages={SECTION_PAGES.inbox ?? []}
          pathname='/inbox/creators'
          navigate={vi.fn()}
          isAdmin
          badges={{ '/inbox': 0, '/inbox/creators': 3 }}
        />
      );
      expect(screen.getByText('3')).toBeInTheDocument();
      expect(screen.queryByText('0')).toBeNull();
    });

    it('現在地の行は bg-card、それ以外は bg-muted', () => {
      render(
        <SectionPageList
          pages={SECTION_PAGES.inbox ?? []}
          pathname='/inbox/creators'
          navigate={vi.fn()}
          isAdmin
          badges={{ '/inbox': 7, '/inbox/creators': 3 }}
        />
      );
      expect(screen.getByText('3')).toHaveClass('bg-card');
      expect(screen.getByText('7')).toHaveClass('bg-muted');
    });
  });
});
