import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagParentPanel } from './TagParentPanel';

const makeEntry = (id: number, name: string) => ({
  id,
  name,
  primaryParentTitle: null as string | null
});

describe('TagParentPanel', () => {
  it('タグが空のとき「親タグなし」が表示される', () => {
    render(<TagParentPanel tags={[]} primaryId={null} onRemove={vi.fn()} onSetPrimary={vi.fn()} />);
    expect(screen.getByText('親タグなし')).toBeInTheDocument();
  });

  it('タグが表示される', () => {
    const tags = [makeEntry(1, '魔法少女'), makeEntry(2, 'ヒロイン')];
    render(
      <TagParentPanel tags={tags} primaryId={null} onRemove={vi.fn()} onSetPrimary={vi.fn()} />
    );
    expect(screen.getByText('魔法少女')).toBeInTheDocument();
    expect(screen.getByText('ヒロイン')).toBeInTheDocument();
  });

  it('primaryId のバッジはアクセントカラーで表示される', () => {
    const tags = [makeEntry(1, '魔法少女'), makeEntry(2, 'ヒロイン')];
    const { container } = render(
      <TagParentPanel tags={tags} primaryId={1} onRemove={vi.fn()} onSetPrimary={vi.fn()} />
    );
    // primary バッジは data-primary="true" 属性を持つ
    const primaryBadge = container.querySelector('[data-primary="true"]');
    expect(primaryBadge).toBeInTheDocument();
    expect(primaryBadge?.textContent).toContain('魔法少女');
  });

  it('バッジクリックで onSetPrimary が呼ばれる', async () => {
    const onSetPrimary = vi.fn();
    const tags = [makeEntry(1, '魔法少女')];
    render(
      <TagParentPanel tags={tags} primaryId={null} onRemove={vi.fn()} onSetPrimary={onSetPrimary} />
    );
    await userEvent.click(screen.getByText('魔法少女'));
    expect(onSetPrimary).toHaveBeenCalledWith(1);
  });

  it('× クリックで onRemove が id とともに呼ばれる', async () => {
    const onRemove = vi.fn();
    const tags = [makeEntry(42, '魔法少女')];
    render(
      <TagParentPanel tags={tags} primaryId={null} onRemove={onRemove} onSetPrimary={vi.fn()} />
    );
    await userEvent.click(screen.getByLabelText('魔法少女 を削除'));
    expect(onRemove).toHaveBeenCalledWith(42);
  });

  it('既に primary のバッジをクリックすると onSetPrimary が null で呼ばれる（primary 解除）', async () => {
    const onSetPrimary = vi.fn();
    const tags = [makeEntry(1, '魔法少女')];
    render(
      <TagParentPanel tags={tags} primaryId={1} onRemove={vi.fn()} onSetPrimary={onSetPrimary} />
    );
    await userEvent.click(screen.getByText('魔法少女'));
    expect(onSetPrimary).toHaveBeenCalledWith(null);
  });
});
