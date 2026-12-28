import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TabChip } from './TabChip';

describe('TabChip', () => {
  it('ラベルを描く', () => {
    render(<TabChip label='情報' active={false} onSelect={vi.fn()} />);
    expect(screen.getByRole('tab', { name: '情報' })).toBeInTheDocument();
  });

  it('count があれば丸バッジを描く', () => {
    render(<TabChip label='ファイル' count={2} active={false} onSelect={vi.fn()} />);
    const badge = screen.getByText('2');
    expect(badge.className).toContain('rounded-full');
  });

  it('count を省略するとバッジを描かない', () => {
    render(<TabChip label='情報' active={false} onSelect={vi.fn()} />);
    expect(screen.getByRole('tab', { name: '情報' }).textContent).toBe('情報');
  });

  it('active のとき面 bg-primary-soft と文字色 text-primary を持つ', () => {
    render(<TabChip label='情報' active={true} onSelect={vi.fn()} />);
    const tab = screen.getByRole('tab', { name: '情報' });
    expect(tab.className).toContain('bg-primary-soft');
    expect(tab.className).toContain('text-primary');
  });

  it('active のときバッジは bg-primary になる', () => {
    render(<TabChip label='ファイル' count={2} active={true} onSelect={vi.fn()} />);
    expect(screen.getByText('2').className).toContain('bg-primary');
  });

  it('非 active のときバッジは bg-muted になる', () => {
    render(<TabChip label='ファイル' count={2} active={false} onSelect={vi.fn()} />);
    const badge = screen.getByText('2');
    expect(badge.className).toContain('bg-muted');
    expect(badge.className).not.toContain('bg-primary');
  });

  it('クリックで onSelect が呼ばれる', async () => {
    const onSelect = vi.fn();
    render(<TabChip label='情報' active={false} onSelect={onSelect} />);
    await userEvent.click(screen.getByRole('tab', { name: '情報' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  // /inbox の「記事 12,345 文字」・取り込みダイアログの記事タブの警告アイコンのように、件数でない添え物を置く
  it('trailing があればバッジの後ろに描く', () => {
    render(
      <TabChip
        label='記事'
        count={2}
        active={false}
        onSelect={vi.fn()}
        trailing={<span data-testid='trailing'>12,345 文字</span>}
      />
    );
    const tab = screen.getByRole('tab', { name: /^記事.*12,345 文字$/ });
    expect(tab.lastElementChild).toBe(screen.getByTestId('trailing'));
  });

  it("role='tab' と aria-selected を持つ", () => {
    render(<TabChip label='情報' active={true} onSelect={vi.fn()} />);
    const tab = screen.getByRole('tab', { name: '情報' });
    expect(tab).toHaveAttribute('aria-selected', 'true');
  });

  it('disabled のとき押せず、onSelect を呼ばない', async () => {
    const onSelect = vi.fn();
    render(<TabChip label='動画' count={0} active={false} disabled onSelect={onSelect} />);
    const tab = screen.getByRole('tab', { name: /動画/ });
    expect(tab).toBeDisabled();
    await userEvent.click(tab);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
