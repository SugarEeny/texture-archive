import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Info } from 'lucide-react';
import { SettingsNav } from './SettingsNav';
import type { SettingsCategory } from './settingsNavigation';

const CATEGORIES: SettingsCategory[] = [
  {
    id: 'display',
    label: '表示',
    icon: Info,
    entries: [
      { id: 'look', label: '見た目' },
      { id: 'home', label: 'ホーム' }
    ]
  },
  { id: 'about', label: 'このアプリについて', icon: Info, entries: [{ id: 'about', label: '版' }] }
];

function renderNav(openIds: string[] = []) {
  const onToggle = vi.fn();
  const onSelect = vi.fn();
  render(
    <SettingsNav
      categories={CATEGORIES}
      openIds={new Set(openIds)}
      currentEntryId='look'
      onToggle={onToggle}
      onSelect={onSelect}
    />
  );
  return { onToggle, onSelect };
}

describe('SettingsNav', () => {
  it('見出しを押すと開閉だけを伝え、中身は切り替えない', async () => {
    const { onToggle, onSelect } = renderNav();
    const root = screen.getByRole('button', { name: '表示' });
    expect(root).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(root);
    expect(onToggle).toHaveBeenCalledWith('display');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('開いた見出しの項目を押すと、その項目を伝える', async () => {
    const { onSelect } = renderNav(['display']);
    await userEvent.click(screen.getByRole('button', { name: 'ホーム' }));
    expect(onSelect).toHaveBeenCalledWith('home');
  });

  // 高さ 0 に畳んだだけだと、見えない項目に Tab で入ってしまう
  it('閉じている見出しの項目は操作できない', () => {
    renderNav();
    expect(screen.getByText('ホーム').closest('[inert]')).not.toBeNull();
  });

  it('項目が 1 つのカテゴリは開閉せず、直接その項目を開く', async () => {
    const { onSelect } = renderNav();
    const row = screen.getByRole('button', { name: 'このアプリについて' });
    expect(row).not.toHaveAttribute('aria-expanded');
    expect(screen.queryByText('版')).not.toBeInTheDocument();
    await userEvent.click(row);
    expect(onSelect).toHaveBeenCalledWith('about');
  });
});
