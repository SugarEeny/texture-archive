import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreatorInboxRow } from './CreatorInboxRow';
import { createMockCreatorInboxItem as mk } from '../../../test-utils/mockCreatorInboxItem';

type Props = React.ComponentProps<typeof CreatorInboxRow>;
function renderRow(item: Props['item'], over: Partial<Props> = {}) {
  const onSelect = vi.fn();
  render(<CreatorInboxRow item={item} selected={false} onSelect={onSelect} {...over} />);
  return onSelect;
}

describe('CreatorInboxRow', () => {
  it('アバター・名前・タグ・2 行目（プラットフォーム名は短縮しない）を出す。行全体が 1 つの button', () => {
    renderRow(mk({ match: 'remembered', creator: { id: 1, name: 'x' } }));
    const row = screen.getByRole('option', { name: /おにはり/ });
    expect(row.tagName).toBe('BUTTON');
    expect(row).toHaveTextContent('お');
    expect(row).toHaveTextContent('覚えた対応');
    expect(row).toHaveTextContent('pixivFANBOX · 決済 1 · プラン 2 · プロフィール 未');
  });

  it('未処理の区切りは太字の foreground、済みは太字にしない', () => {
    renderRow(
      mk({
        plans: { planCount: 1, unregisteredCount: 0, goneUnboundCount: 0, plans: [] }
      })
    );
    expect(screen.getByText('決済 1').className).toContain('text-foreground');
    expect(screen.getByText('プラン 済').className).not.toContain('text-foreground');
  });

  it('データの無い種類は出さない', () => {
    renderRow(mk({ payments: null, profile: null }));
    const row = screen.getByRole('option');
    expect(row).not.toHaveTextContent('決済');
    expect(row).not.toHaveTextContent('プロフィール');
    expect(row).toHaveTextContent('プラン 2');
  });

  it('タグ: 名前で一致は muted、未対応は警告枠', () => {
    const { unmount } = render(
      <CreatorInboxRow item={mk({ match: 'name' })} selected={false} onSelect={vi.fn()} />
    );
    expect(screen.getByText('名前で一致').className).toContain('bg-muted');
    unmount();
    render(<CreatorInboxRow item={mk()} selected={false} onSelect={vi.fn()} />);
    const tag = screen.getByText('未対応');
    expect(tag.className).toContain('border-warning');
    expect(tag.className).toContain('text-warning');
  });

  it('選択中は面（bg-primary-soft）と主色の文字。左端バーや枠は付けない', () => {
    renderRow(mk(), { selected: true });
    const row = screen.getByRole('option');
    expect(row).toHaveAttribute('aria-selected', 'true');
    expect(row.className).toContain('bg-primary-soft');
    expect(row.className).toContain('text-primary');
    expect(row.className).not.toMatch(/border-l|ring-|\bborder-primary\b/);
  });

  it('押すと onSelect に項目を渡す', async () => {
    const item = mk();
    const onSelect = renderRow(item);
    await userEvent.click(screen.getByRole('option'));
    expect(onSelect).toHaveBeenCalledWith(item);
  });

  it('showChevron のときだけ右端に chevron', () => {
    const { container, rerender } = render(
      <CreatorInboxRow item={mk()} selected={false} onSelect={vi.fn()} />
    );
    expect(container.querySelector('svg.lucide-chevron-right')).toBeNull();
    rerender(<CreatorInboxRow item={mk()} selected={false} onSelect={vi.fn()} showChevron />);
    expect(container.querySelector('svg.lucide-chevron-right')).not.toBeNull();
  });

  it('名前が空でも落ちない（アバターは「?」）', () => {
    renderRow(mk({ name: '' }));
    expect(screen.getByRole('option')).toHaveTextContent('?');
  });
});
