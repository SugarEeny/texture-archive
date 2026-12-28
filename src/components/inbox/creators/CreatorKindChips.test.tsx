import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreatorKindChips } from './CreatorKindChips';

const counts = { total: 24, payments: 12, plans: 7, profile: 5, unmatched: 3 };

describe('CreatorKindChips', () => {
  it('4 つのチップに人数を添えて並べる', () => {
    render(<CreatorKindChips counts={counts} selected={[]} onToggle={vi.fn()} />);
    const chips = screen.getAllByRole('button');
    expect(chips.map((c) => c.textContent)).toEqual([
      '決済12',
      'プラン7',
      'プロフィール5',
      '未対応3'
    ]);
  });

  it('選択中は aria-pressed と primary-soft。複数選べる', () => {
    render(<CreatorKindChips counts={counts} selected={['plans', 'profile']} onToggle={vi.fn()} />);
    const pressed = (name: RegExp) => screen.getByRole('button', { name });
    expect(pressed(/^プラン/)).toHaveAttribute('aria-pressed', 'true');
    expect(pressed(/^プラン/).className).toContain('bg-primary-soft');
    expect(pressed(/^プラン/).className).toContain('text-primary');
    expect(pressed(/^プロフィール/)).toHaveAttribute('aria-pressed', 'true');
    expect(pressed(/^決済/)).toHaveAttribute('aria-pressed', 'false');
    expect(pressed(/^決済/).className).toContain('bg-muted');
  });

  it('押すとその種類で onToggle', async () => {
    const onToggle = vi.fn();
    render(<CreatorKindChips counts={counts} selected={[]} onToggle={onToggle} />);
    await userEvent.click(screen.getByRole('button', { name: /^未対応/ }));
    expect(onToggle).toHaveBeenCalledWith('unmatched');
  });

  it('compact はタイトな余白（padding 8 / gap 4）', () => {
    const { rerender } = render(
      <CreatorKindChips counts={counts} selected={[]} onToggle={vi.fn()} />
    );
    expect(screen.getByRole('button', { name: /^決済/ }).className).toContain('px-3');
    rerender(<CreatorKindChips counts={counts} selected={[]} onToggle={vi.fn()} compact />);
    const chip = screen.getByRole('button', { name: /^決済/ });
    expect(chip.className).toContain('px-2');
    expect(chip.className).toContain('gap-1');
  });
});
