import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TagSelectedPanel } from './TagSelectedPanel';
import type { TagEntry } from '../../hooks/useTagForm';

const tags: TagEntry[] = [
  { id: 1, name: 'SF', primaryParentTitle: 'ジャンル' },
  { id: 2, name: '百合', primaryParentTitle: null }
];

describe('TagSelectedPanel', () => {
  it('選択済みタグが Badge で表示される', () => {
    render(<TagSelectedPanel tags={tags} onRemove={vi.fn()} />);
    expect(screen.getByText(/SF/)).toBeInTheDocument();
    expect(screen.getByText(/^百合/)).toBeInTheDocument();
  });

  it('Badge をクリックすると onRemove(index) が呼ばれる', () => {
    const onRemove = vi.fn();
    render(<TagSelectedPanel tags={tags} onRemove={onRemove} />);
    fireEvent.click(screen.getByText(/SF/));
    expect(onRemove).toHaveBeenCalledWith(0);
  });

  it('2番目のタグをクリックすると onRemove(1) が呼ばれる', () => {
    const onRemove = vi.fn();
    render(<TagSelectedPanel tags={tags} onRemove={onRemove} />);
    fireEvent.click(screen.getByText(/^百合/));
    expect(onRemove).toHaveBeenCalledWith(1);
  });

  it('tags が空のとき「タグなし」が表示される', () => {
    render(<TagSelectedPanel tags={[]} onRemove={vi.fn()} />);
    expect(screen.getByText('タグなし')).toBeInTheDocument();
  });

  it('emptyText で空のときの文言を変えられる', () => {
    render(<TagSelectedPanel tags={[]} onRemove={vi.fn()} emptyText='親タグなし' />);
    expect(screen.getByText('親タグなし')).toBeInTheDocument();
  });
});
