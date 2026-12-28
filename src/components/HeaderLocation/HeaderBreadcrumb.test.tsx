import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { HeaderBreadcrumb } from './HeaderBreadcrumb';
import { resolveNavLocation, type NavLocation } from '../Sidebar/sidebarPages';
import { useAuth } from '../../contexts/AuthContext';
import type { AuthContextValue } from '../../contexts/AuthContext';

vi.mock('../../contexts/AuthContext');

function setup(pathname: string, extra: Partial<NavLocation> = {}) {
  vi.mocked(useAuth).mockReturnValue({ isAdmin: true } as AuthContextValue);
  const location = resolveNavLocation(pathname, '');
  if (!location) throw new Error('unresolved');
  render(
    <MemoryRouter>
      <HeaderBreadcrumb location={{ ...location, ...extra }} />
    </MemoryRouter>
  );
}

describe('HeaderBreadcrumb', () => {
  it('セクション名は button ではなく、ページ名は button', () => {
    setup('/creators');
    expect(screen.getByText('カタログ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'カタログ' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /クリエイター/ })).toBeInTheDocument();
  });

  it('page が無い（動的セクション）ならボタン無しでセクション名だけ', () => {
    setup('/dashboard');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('ダッシュボード')).toBeInTheDocument();
  });

  it('badges と attention をメニューへ中継する', async () => {
    setup('/inbox/creators', { badges: { '/inbox': 12 }, attention: true });
    expect(screen.getByTestId('attention-dot')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /クリエイター/ }));
    expect(screen.getByText('12')).toBeInTheDocument();
  });
});
