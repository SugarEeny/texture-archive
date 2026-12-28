import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AudioSidePanel } from './AudioSidePanel';

describe('AudioSidePanel', () => {
  it('選択中のタブの中身だけを表示する', () => {
    render(
      <AudioSidePanel
        tab='queue'
        onTabChange={vi.fn()}
        bookmarkCount={0}
        queueContent={<div>キューの中身</div>}
        bookmarkContent={<div>ブックマークの中身</div>}
      />
    );
    expect(screen.getByText('キューの中身')).toBeInTheDocument();
    expect(screen.queryByText('ブックマークの中身')).not.toBeInTheDocument();
  });

  it('「しおり」タブを押すと onTabChange が呼ばれる', async () => {
    const onTabChange = vi.fn();
    render(
      <AudioSidePanel
        tab='queue'
        onTabChange={onTabChange}
        bookmarkCount={3}
        queueContent={<div>キューの中身</div>}
        bookmarkContent={<div>ブックマークの中身</div>}
      />
    );
    await userEvent.click(screen.getByRole('tab', { name: 'ブックマーク 3' }));
    expect(onTabChange).toHaveBeenCalledWith('bookmarks');
  });

  it('件数はタブラベルに添える（0件でも「しおり」だけ出してタブ自体は消さない）', () => {
    render(
      <AudioSidePanel
        tab='queue'
        onTabChange={vi.fn()}
        bookmarkCount={0}
        queueContent={<div>キューの中身</div>}
        bookmarkContent={<div>ブックマークの中身</div>}
      />
    );
    expect(screen.getByRole('tab', { name: 'ブックマーク' })).toBeInTheDocument();
  });

  it('選択中のタブは bg-primary-soft と text-primary のクラスを持つ', () => {
    render(
      <AudioSidePanel
        tab='bookmarks'
        onTabChange={vi.fn()}
        bookmarkCount={1}
        queueContent={<div>キューの中身</div>}
        bookmarkContent={<div>ブックマークの中身</div>}
      />
    );
    const active = screen.getByRole('tab', { name: 'ブックマーク 1' });
    expect(active.className).toContain('bg-primary-soft');
    expect(active.className).toContain('text-primary');
    const inactive = screen.getByRole('tab', { name: 'キュー' });
    expect(inactive.className).not.toContain('bg-primary-soft');
  });
});
