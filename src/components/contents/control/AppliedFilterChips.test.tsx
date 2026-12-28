import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppliedFilterChips } from './AppliedFilterChips';
import type { AppliedFilterChip } from '../../../utils/contentsFilter/appliedFilterChips';

function chip(over: Partial<AppliedFilterChip> & { key: string }): AppliedFilterChip {
  return {
    label: over.key,
    tone: 'default',
    removeLabel: `「${over.key}」を外す`,
    patch: {},
    ...over
  };
}

describe('AppliedFilterChips', () => {
  it('0 件なら何も描かない', () => {
    const { container } = render(<AppliedFilterChips chips={[]} count={0} onRemove={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('見出し「適用中」と「N 項目」を出す（N は count）', () => {
    render(<AppliedFilterChips chips={[chip({ key: '漫画' })]} count={3} onRemove={vi.fn()} />);
    expect(screen.getByText('適用中')).toBeInTheDocument();
    expect(screen.getByText('3 項目')).toBeInTheDocument();
  });

  it('tone ごとに面と文字色が変わる', () => {
    render(
      <AppliedFilterChips
        chips={[
          chip({ key: 'a', tone: 'default' }),
          chip({ key: 'b', tone: 'exclude' }),
          chip({ key: 'c', tone: 'missing' })
        ]}
        count={3}
        onRemove={vi.fn()}
      />
    );
    const tone = (label: string) => screen.getByText(label).parentElement;
    expect(tone('a')).toHaveClass('bg-primary-soft', 'text-primary');
    expect(tone('b')).toHaveClass('bg-destructive/10', 'text-destructive');
    expect(tone('c')).toHaveClass('bg-muted', 'text-muted-foreground');
  });

  it('✕ を押すとそのチップで onRemove が呼ばれる', async () => {
    const onRemove = vi.fn();
    const target = chip({ key: 'タグ', removeLabel: '「タグ」を外す' });
    render(<AppliedFilterChips chips={[target]} count={1} onRemove={onRemove} />);

    await userEvent.click(screen.getByRole('button', { name: '「タグ」を外す' }));

    expect(onRemove).toHaveBeenCalledExactlyOnceWith(target);
  });
});
